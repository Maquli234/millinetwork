# Still Got The Blues

A static classroom quiz with 50 networking and red-team fundamentals questions. All scripts, styles and artwork are in this folder. The quiz runs entirely in a browser.

## Open in VS Code

Extract the ZIP. In VS Code, choose **File → Open Folder** and select the folder containing `index.html`. On a machine with the VS Code command-line launcher installed, you can also run `code .` from that folder.

For a quick look, open `index.html` in your browser. For a consistent browser storage origin while editing, choose **Terminal → New Terminal** in VS Code and serve the project using Python 3.

Linux or macOS:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Windows with the Python launcher:

```powershell
py -3 -m http.server 8000 --bind 127.0.0.1
```

Open <http://127.0.0.1:8000/>. Save a code change and refresh the browser to see it. Press Ctrl+C in the terminal to stop the local server.

## Work with Codex

In VS Code Extensions, install **Codex – OpenAI’s coding agent** from **OpenAI**. Open its panel, sign in with your ChatGPT account and start a chat with this folder open.

Example prompt:

> Replace one Linux networking question in questions.js with a different command-output scenario. Keep the Linux topic at seven questions and the quiz at 50. Check the answer index and explanation after editing.

[Official extension on the VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=openai.chatgpt)

## Find the code

| File | What you can edit |
| --- | --- |
| `questions.js` | The seven topics, 43 multiple-choice questions, seven typed-command tasks, explanations and terminal samples. Legacy slots let existing runs finish the original quiz. |
| `language.js` | English and Azerbaijani interface text and the language preference. |
| `engine.js` | Text-only command grading, attempts, completion rules and score calculation. |
| `app.js` | Rendering, browser saves, answer checking, keyboard controls and missed-question review. |
| `index.html` | Page structure, banner and lab guide. |
| `styles.css` | Colors, typography, responsive layouts and feedback states. |
| `assets/` | The network-node logo and responsive topology illustrations. |

## Publish your edited copy

Upload `index.html`, the JavaScript/CSS source files (`questions.js`, `language.js`, `engine.js`, `app.js`, `styles.css`) and the entire `assets/` folder to a static host. Keep `index.html` at the site root. No build command is required. Share the host’s HTTPS link with students.
# millinetwork
