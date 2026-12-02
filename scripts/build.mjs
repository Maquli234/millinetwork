import {cp, mkdir} from 'node:fs/promises';
await mkdir('dist', {recursive:true});
for (const file of ['index.html','admin.html','admin.js','app.js','classroom.js','reporting.js','questions.js','engine.js','language.js','styles.css','assets']) {
  await cp(file, 'dist/'+file, {recursive:true});
}
