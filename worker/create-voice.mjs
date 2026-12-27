// Создаёт приватный клон голоса: node create-voice.mjs "путь к записи"
import { readFile, writeFile } from "node:fs/promises";
import { basename } from "node:path";

const varsFile = new URL(".dev.vars", import.meta.url);
const vars = await readFile(varsFile, "utf8");
const key = vars.match(/^FISH_API_KEY=[ \t]*"?([^"\r\n]+)/m)?.[1].trim();
const file = process.argv[2];
if (!key) throw new Error("Впишите FISH_API_KEY в файл worker/.dev.vars");
if (!file) throw new Error("Укажите путь к записи голоса");

const form = new FormData();
form.set("type", "tts");
form.set("title", "Мой голос");
form.set("visibility", "private");
form.set("train_mode", "fast");
form.set("voices", new Blob([await readFile(file)]), basename(file));

const res = await fetch("https://api.fish.audio/model", {
  method: "POST",
  headers: { Authorization: `Bearer ${key}` },
  body: form,
});
if (!res.ok) throw new Error(`Fish Audio ответил ${res.status}: ${await res.text()}`);
const model = await res.json();
await writeFile(varsFile, vars.replace(/^VOICE_ID=.*$/m, `VOICE_ID=${model._id}`));
console.log(`Голос создан, состояние: ${model.state}, видимость: ${model.visibility}`);
if (model.visibility !== "private") console.warn("ВНИМАНИЕ: голос не приватный, проверьте его в fish.audio");
