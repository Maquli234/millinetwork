"""Run against a disposable local classroom; creates two student runs and exercises the real API."""
from getpass import getpass
import json
import os
import shutil
from contextlib import ExitStack
from urllib import request, error
from uuid import uuid4
from selenium import webdriver
from selenium.webdriver.chrome.service import Service
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.support.ui import Select, WebDriverWait
from selenium.common.exceptions import StaleElementReferenceException

base=os.environ.get("TEST_ORIGIN","http://127.0.0.1:3000")
assert base.startswith("http://127.0.0.1:")
def profile(stack):
    opts=webdriver.ChromeOptions()
    opts.binary_location=shutil.which("chromium")
    for flag in ["--headless=new","--no-sandbox","--disable-dev-shm-usage","--disable-background-networking"]:
        opts.add_argument(flag)
    return stack.enter_context(webdriver.Chrome(service=Service(shutil.which("chromedriver")),options=opts))
def el(d,css): return d.find_element(By.CSS_SELECTOR,css)
def wait(d,fn): return WebDriverWait(d,20,ignored_exceptions=(StaleElementReferenceException,)).until(lambda _:fn())
def post(d,action,**args):
    return d.execute_async_script("""const [body,done]=arguments;
      fetch('/api/classroom',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
      .then(async r=>done([r.status,await r.json()])).catch(()=>done([0,{}]));""",dict(action=action,**args))
def data(d): return post(d,"dashboard")[1]["rows"]
def runrow(d,id): return next(r for r in data(d) if r["id"]==id)
def switch(d,lang): Select(el(d,"#language")).select_by_value(lang)
def start(d,lang):
    d.get(base); switch(d,lang)
    assert el(d,"#entry-notice").is_displayed() and not el(d,"#workspace").is_displayed()
    notice = {"en":"Your teacher can see your username, current question, and when this quiz tab is hidden or visible again.",
              "az":"Müəlliminiz istifadəçi adınızı, hansı sualda olduğunuzu və test vərəqinin nə vaxt gizlənib yenidən göründüyünü görə bilər."}
    assert el(d,"#entry-notice").text==notice[lang]
    el(d,"#entry-form button").click()
    assert el(d,"#entry-error").text==d.execute_script("return t('enterName')")
    el(d,"#student-name").send_keys("admin",Keys.ENTER)
    wait(d,lambda:el(d,"#workspace").is_displayed())
    return d.execute_script("return classroomReporting.enrollment(run.id).id")
def direct(d, path, payload=None):
    # Use the student's real test JWT to exercise PostgREST policies independently of Vercel.
    cookies=d.execute_cdp_cmd("Network.getCookies",{"urls":[base+"/api/classroom"]})["cookies"]
    token=next(c["value"] for c in cookies if c["name"]=="quiz_student_access")
    headers={"Authorization":"Bearer "+token,"apikey":os.environ["TEST_PUBLISHABLE_KEY"],"Content-Type":"application/json"}
    url=os.environ["TEST_SUPABASE_URL"]+"/rest/v1/"+path
    req=request.Request(url,None if payload is None else json.dumps(payload).encode(),headers)
    try:
        with request.urlopen(req) as r:return r.status,json.loads(r.read() or b"null")
    except error.HTTPError as e:return e.code,None

with ExitStack() as stack:
    teacher,a,b=[profile(stack) for _ in range(3)]
    teacher.get(base+"/admin")
    el(teacher,"#login-name").send_keys("admin")
    switch(teacher,"az")
    el(teacher,"#login-password").send_keys("invalid",Keys.ENTER)
    wait(teacher,lambda:el(teacher,"#dashboard-message").text==teacher.execute_script("return t('loginFailed')"))
    el(teacher,"#login-password").clear()
    switch(teacher,"en")
    el(teacher,"#login-password").send_keys(os.environ.get("TEST_TEACHER_PASSWORD") or getpass("Local teacher password: "),Keys.ENTER)
    wait(teacher,lambda:el(teacher,"#dashboard").is_displayed())
    # Drop only the short-lived access cookie; the teacher refresh session must still work.
    teacher.execute_cdp_cmd("Network.deleteCookies",{"name":"quiz_teacher_access","url":base+"/api/classroom"})
    assert post(teacher,"dashboard")[0]==200
    one,two=start(a,"en"),start(b,"az")
    assert one!=two
    wait(teacher,lambda:len(teacher.find_elements(By.CSS_SELECTOR,'tr[data-run="'+two+'"]'))==1)
    assert runrow(teacher,one)["username"]==runrow(teacher,two)["username"]=="admin"
    assert one[:8] in el(teacher,'tr[data-run="'+one+'"] .run-reference').text
    assert post(a,"dashboard")[0] in [401,403] and post(b,"timeline",run=one)[0] in [401,403]
    assert direct(a,"quiz_runs?select=*")== (200,[])
    assert direct(a,"quiz_visibility_events?select=*")== (200,[])
    assert direct(a,"rpc/quiz_is_teacher",{})==(200,False)
    assert direct(a,"rpc/quiz_start",dict(p_run=two,p_name="admin",p_question=1,p_visibility="visible"))[0]==403
    assert post(a,"report",run=two,id=str(uuid4()),kind="transition",visibility="hidden",question=1,at="2026-01-01T00:00:00Z")[0]==403
    # Open the native selector and interact with the quiz before changing tabs.
    switch(a,"az");switch(a,"en");el(a,"#quiz").send_keys("a")
    wait(a,lambda:a.execute_script("return run.selected===0"));el(a,"#check").click()
    wait(a,lambda:"2 attempts" in el(a,".attempts").text)
    assert el(a,".difficulty-tag").text=="Easy"
    score=el(a,".stat-value").text
    switch(a,"az")
    assert el(a,".difficulty-tag").text=="Asan" and "2 cəhd" in el(a,".attempts").text
    switch(a,"en")
    assert runrow(teacher,one)["hidden_count"]==0
    handle=a.current_window_handle
    a.switch_to.new_window("tab")
    wait(teacher,lambda:runrow(teacher,one)["visibility"]=="hidden")
    assert runrow(teacher,two)["hidden_count"]==0
    a.switch_to.window(handle)
    wait(teacher,lambda:runrow(teacher,one)["visibility"]=="visible")
    events=post(teacher,"timeline",run=one)[1]["rows"]
    assert [e["visibility"] for e in events]==["hidden","visible"] and all(e["question"]==1 for e in events)
    assert direct(a,"quiz_visibility_events?select=*")==(200,[])
    event=events[0]
    assert post(a,"report",id=event["id"],run=one,kind="transition",question=1,visibility="hidden",at=event["occurred_at"])[0]==200
    assert runrow(teacher,one)["hidden_count"]==1
    wait(teacher,lambda:'Quiz visible' in el(teacher,'tr[data-run="'+one+'"]').text)
    el(teacher,'button[data-run="'+one+'"]').click()
    wait(teacher,lambda:len(teacher.find_elements(By.CSS_SELECTOR,"#events li"))==2)
    switch(teacher,"az");assert 'yenidən görünür' in el(teacher,"#events").text
    switch(a,"az")
    prompt=el(a,"#prompt").text
    a.refresh()
    wait(a,lambda:el(a,"#workspace").is_displayed())
    assert el(a,"#prompt").text==prompt and el(a,".stat-value").text==score
    assert el(a,".difficulty-tag").text=="Asan" and "2 cəhd" in el(a,".attempts").text
    switch(a,"en")
    wait(a,lambda:a.execute_script("return !Object.keys(localStorage).some(k=>k.startsWith('blues-lab.class.pending.'))"))
    assert a.execute_script("return run.id")==one and "2 attempts remaining" in el(a,".attempts").text
    # Disconnect an active page, answer, hide/show, then deliver the retained observations.
    before=runrow(teacher,one)["hidden_count"]
    a.execute_cdp_cmd("Network.emulateNetworkConditions",dict(offline=True,latency=0,downloadThroughput=0,uploadThroughput=0))
    el(a,"#quiz").send_keys("b");wait(a,lambda:a.execute_script("return run.selected===1"));el(a,"#check").click()
    wait(a,lambda:a.execute_script("return run.history.length===1"))
    other=next(h for h in a.window_handles if h!=handle)
    a.switch_to.window(other);a.switch_to.window(handle)
    assert runrow(teacher,one)["hidden_count"]==before
    # Wait for the real 90-second server freshness window with the page disconnected.
    WebDriverWait(teacher,105,poll_frequency=1).until(lambda _: "Bağlantının vəziyyəti məlum deyil" in
        el(teacher,'tr[data-run="'+one+'"]').text)
    assert runrow(teacher,one)["visibility"]=="visible"
    a.execute_cdp_cmd("Network.emulateNetworkConditions",dict(offline=False,latency=0,downloadThroughput=-1,uploadThroughput=-1))
    wait(teacher,lambda:runrow(teacher,one)["hidden_count"]==before+1)
    wait(teacher,lambda:runrow(teacher,one)["question"]==2)
    assert runrow(teacher,two)["hidden_count"]==0

    # Seed only the preceding browser answers, then type and grade each real command.
    for index,value in [(35,"tcpdump -en arp"),(36,"ip neighbor show"),(43,"ip -br a"),(44,"ip link show eth0"),
                        (47,"ping -c3 192.0.2.1"),(48,"dig @192.0.2.53 mixer.example A"),(49,"traceroute -n 203.0.113.9")]:
        b.execute_script("run.history=QUESTIONS.slice(0,arguments[0]).map(q=>[q.answer]);run.tries=[];run.nextAt=null;run.selected=null;save();render()",index)
        assert el(b,".command-label").text=="Əmri daxil et"
        before_typing=runrow(teacher,two)["hidden_count"]
        el(b,"#command").send_keys(value)
        assert runrow(teacher,two)["hidden_count"]==before_typing
        if index==35:
            b.refresh()
            wait(b,lambda:el(b,"#command").get_attribute("value")==value)
            wait(b,lambda:b.execute_script("return !Object.keys(localStorage).some(k=>k.startsWith('blues-lab.class.pending.'))"))
        before_typing=runrow(teacher,two)["hidden_count"]
        el(b,"#command").send_keys(Keys.ENTER)
        wait(b,lambda:b.execute_script("return run.tries.length===1 && run.nextAt!==null"))
        assert runrow(teacher,two)["hidden_count"]==before_typing
    wait(b,lambda:el(b,"#prompt").text=="Nəticələriniz")
    wait(teacher,lambda:runrow(teacher,two)["finished"])
    done=runrow(teacher,two)
    b_handle=b.current_window_handle;b.switch_to.new_window("tab");b.switch_to.window(b_handle)
    assert done==runrow(teacher,two)
    assert b.execute_script("return summarize(run).correct")==50
    # Loopback routes can remain reachable in Chromium offline mode. Block the local API too.
    teacher.execute_cdp_cmd("Network.enable",{})
    teacher.execute_cdp_cmd("Network.setBlockedURLs",{"urls":["*/api/classroom"]})
    teacher.execute_cdp_cmd("Network.emulateNetworkConditions",dict(offline=True,latency=0,downloadThroughput=0,uploadThroughput=0))
    el(teacher,"#logout").click()
    wait(teacher,lambda:el(teacher,"#dashboard-message").text==teacher.execute_script("return t('retryLogout')"))
    assert not el(teacher,"#dashboard").is_displayed() and not teacher.find_elements(By.CSS_SELECTOR,"#runs tr")
    teacher.execute_cdp_cmd("Network.setBlockedURLs",{"urls":[]})
    teacher.execute_cdp_cmd("Network.emulateNetworkConditions",dict(offline=False,latency=0,downloadThroughput=-1,uploadThroughput=-1))
    el(teacher,"#logout").click();wait(teacher,lambda:el(teacher,"#login-panel").is_displayed())
    assert post(teacher,"dashboard")[0]==401
    print("PASS: teacher and two anonymous profiles; same username; RLS and API denial; real tab transitions and one-count retry; both languages; offline queue, progress and refresh; seven typed commands; completion, polling, timeline and logout.")
