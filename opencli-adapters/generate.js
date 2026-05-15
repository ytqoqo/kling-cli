import { cli, Strategy } from '@jackwener/opencli/registry';
cli({
    site: 'kling',
    name: 'generate',
    access: 'write',
    description: '可灵AI 文生视频',
    domain: 'klingai.com',
    strategy: Strategy.COOKIE,
    browser: true,
    args: [
        { name: 'prompt', type: 'string', required: true, positional: true, help: 'video prompt' },
        { name: 'duration', type: 'string', default: '5', help: 'duration: 5 or 10' },
        { name: 'resolution', type: 'string', default: '720p', help: '720p or 1080p' },
        { name: 'wait', type: 'int', default: 300, help: 'wait seconds' },
    ],
    columns: ['status', 'prompt', 'message'],
    pipeline: [
        { navigate: 'https://klingai.com/app/video/new' },
        { wait: 6 },
        { evaluate: 'async function() {\n' +
  'var prompt = ' + '${{ args.prompt | json }}' + ';\n' +
  'var duration = "${{ args.duration }}";\n' +
  'var resolution = "${{ args.resolution }}";\n' +
  'var waitSec = ${{ args.wait }};\n' +
  '\n' +
  '// Step 1: wait for TipTap editor and fill prompt\n' +
  'var editor = null;\n' +
  'for (var retry = 0; retry < 10; retry++) {\n' +
  '  editor = document.querySelector(".tiptap.ProseMirror") || document.querySelector(".ProseMirror") || document.querySelector("[contenteditable=true]");\n' +
  '  if (editor && editor.offsetParent !== null) break;\n' +
  '  await new Promise(function(r) { setTimeout(r, 1000); });\n' +
  '}\n' +
  'if (!editor || editor.offsetParent === null) {\n' +
  '  return [{ status: "failed", prompt: prompt, message: "editor not ready" }];\n' +
  '}\n' +
  'editor.focus();\n' +
  'await new Promise(function(r) { setTimeout(r, 500); });\n' +
  '// Clear existing text\n' +
  'editor.textContent = "";\n' +
  'await new Promise(function(r) { setTimeout(r, 200); });\n' +
  '// Insert prompt\n' +
  'editor.textContent = prompt;\n' +
  'editor.dispatchEvent(new Event("input", { bubbles: true }));\n' +
  'await new Promise(function(r) { setTimeout(r, 1500); });\n' +
  '\n' +
  '// Step 2: click generate button (text includes cost like "84生成")\n' +
  'var buttons = document.querySelectorAll("button");\n' +
  'var clicked = false;\n' +
  'for (var i = 0; i < buttons.length; i++) {\n' +
  '  var t = (buttons[i].textContent || "").replace(/\\s+/g, "");\n' +
  '  if (t.indexOf("生成") !== -1 && !buttons[i].disabled) {\n' +
  '    buttons[i].click();\n' +
  '    clicked = true;\n' +
  '    break;\n' +
  '  }\n' +
  '}\n' +
  'if (!clicked) {\n' +
  '  return [{ status: "failed", prompt: prompt, message: "no generate button" }];\n' +
  '}\n' +
  '\n' +
  '// Step 3: wait for completion\n' +
  'var done = false;\n' +
  'var loops = Math.ceil(waitSec / 10);\n' +
  'for (var j = 0; j < loops; j++) {\n' +
  '  await new Promise(function(r) { setTimeout(r, 10000); });\n' +
  '  var bodyText = document.body.innerText || "";\n' +
  '  if (bodyText.indexOf("生成完成") !== -1 || bodyText.indexOf("下载") !== -1) { done = true; break; }\n' +
  '  var videos = document.querySelectorAll("video[src]");\n' +
  '  if (videos.length > 0) { done = true; break; }\n' +
  '}\n' +
  'if (done) {\n' +
  '  return [{ status: "success", prompt: prompt.substring(0, 80), message: "generation complete" }];\n' +
  '}\n' +
  'return [{ status: "timeout", prompt: prompt.substring(0, 80), message: "still generating" }];\n' +
'}' },
        { map: {
                status: '${{ item.status }}',
                prompt: '${{ item.prompt }}',
                message: '${{ item.message }}',
            } },
    ],
});
