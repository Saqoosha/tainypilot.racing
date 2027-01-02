// The instructions that somebody pastes to their AI agent. They must be enough alone: the agent sees nothing else.
import { PARTS, TEXT_MAX } from "./drone";
import { PICKS } from "./setup";
export interface Brief { page: string; /** For a machine without a person. Without it the program asks for a click. */ key?: { key: string; days: number }; language: string; courses: { id: string; name: string; order: string }[] }
export function instructions(b: Brief) {
  const site = new URL(b.page).origin, options = (k: keyof typeof PICKS) => PICKS[k].map(([en]) => `"${en}"`).join(", ");
  return `# Task: prepare my flight for the tAInyPilot time attack

The time attack is a public board for small drones that are flown by an AI their owner built: the fastest three laps in a row, without a human pilot. (tAInyPilot is the organiser's own AI system. Every entrant brings their own.) Prepare one entry from the files on this computer, upload it for review and give me the link. I look at everything there and send it myself. You cannot send or publish it${b.key ? ", and the key below cannot either" : ""}.

Talk to me in ${b.language}. Write the entry in English.

## Rules
- Never guess or invent. Take facts from files, logs and code. Ask me for what you cannot find, in one message.
- Real flights only, no simulator.
- Do not cut a video or change its speed. The laps are measured frame by frame.
- Do not change or delete my files. Work in a new folder.
${b.key ? "- The key at the end belongs to me. Use it only in the command below; do not write it to a file or show it elsewhere." : "- No password and no key is needed, so do not ask me for one. I allow the upload myself, with a click on a page."}

## Steps

1. Find the flight. If more than one could be meant, ask me which. I need two videos of the same flight:
   - dvr: the drone's own picture, uncut, from takeoff to landing
   - outside: a view from outside that shows the drone on the course (best from close by, with the cube and the whole path of the drone filling the picture, at 60 frames a second; not a condition)

   MP4, MOV, TS, MKV or WebM, at most 1 GB each. H.264 and HEVC files stay as they are, also HDR ones from a phone. Convert only an AVI, another codec, or a file over 1 GB. Keep every frame and its time stamp:
   ffmpeg -i in.avi -map 0:v:0 -fps_mode passthrough -c:v libx264 -crf 18 -pix_fmt yuv420p -movflags +faststart dvr.mp4
   This leaves out the sound; it is not needed. Then count the frames that can be decoded in both files (ffprobe -count_frames) and compare the time of the first and the last one. Small gaps that the recorder made stay as they are; mention them in unsure.
   Make sure that both show the same flight: the time between two passes you can see in both has to be the same.

2. Get the program (Node 20 or later, one readable file, no dependencies). Read it first if you like: it talks only to this site, uploads cleaned copies of the two videos and your entry, and opens one link in the browser:
   curl -fsS -o send-flight.mjs ${site}/time-attack/send-flight.mjs

3. Write flight.json. All values here are examples, replace every one:
{
  "course": "cube-0",
  "flown": "2026-12-31",
  "claimed": 8.123,
  "builder": "name or team that built the drone",
  "drone": "BETAFPV Air65",
  "computer": ["On a computer on the ground", "MacBook Pro M4"],
  "sensors": ["The drone's camera", "Gyro and accelerometer"],
  "knows": ["Map of the room", "Place of the obstacles"],
  "parts": { ${PARTS.map((p) => `"${p.key}": ${p.unit ? p.eg : `"${p.eg}"`}`).join(", ")} },
  "dvr": "dvr.mp4",
  "outside": "outside.mp4",
  "unsure": "what you were not sure about, for me to check",
  "log": "log.json"
}
   - course: one of
${b.courses.map((c) => `     ${c.id} (${c.name}), openings of a lap in order: ${c.order}`).join("\n")}
   - flown: the date of the flight. claimed: the best three laps in a row, without the first lap after takeoff, in seconds, from my log or counted in the DVR. Other people measure it from the DVR later.
     A lap runs from one pass through the first opening to the same pass a lap later.
   - computer, where the flight is computed: ${options("computer")}. You may add the model.
   - sensors, what the drone flies by: ${options("sensors")}. You may add others, or write your own where none fits, for example "Gyro in the flight controller".
   - knows, what it was given before the flight: ${options("knows")}. You may add others. "Nothing" stands alone.
   - parts: what the drone is made of. ${PARTS.map((p) => `${p.key}: ${p.en.toLowerCase()}${p.unit ? ` (number, ${p.unit})` : ""}`).join("; ")}. Texts up to ${TEXT_MAX} characters. Look in notes, logs and the flight controller's settings, ask me for the rest in one message, and leave out what nobody knows. Say in unsure which values were not measured on this drone.
   - builder: leave it out to use my Discord name. unsure (at most 1000 characters) and log are optional.
   - Paths are relative to flight.json. computer and sensors: at most 160 characters together, knows 200. Each of your own additions should be short, about 50 characters.

4. Write log.json if there are flight logs. Every field is optional. Give what the logs really hold and leave out the rest. It is shown with the flight once the time is confirmed.
{
  "laps": [12.345, 15.112, 17.901, 20.688],
  "passes": [["S", 12.345], ["T", 12.71]],
  "path": [[12.345, 0.01, -0.31, 0.40], [12.355, 0.01, -0.27, 0.41]],
  "details": { "Weight": "24 g with battery", "Control rate": "100 Hz", "Policy": "PPO, 3 layers" },
  "source": "where the numbers come from, for example: estimator log at 100 Hz"
}
   - All times are seconds in the DVR file, as a video player shows them. If the log has another clock, find the offset and say in source how you found it. The check in step 5 cannot see a wrong clock: look at the DVR pictures at the start of two laps, the camera has to be at the opening.
   - laps: every pass through the first opening that starts or ends a lap, so one more entry than there are laps. Take the moment the drone crosses the plane of the opening, from the same source as the path.
   - passes: every opening passed, in order. On the cube: S is the start side, N the back, W left, E right, T top, B bottom.
   - path: [seconds, x, y, z] in metres, 20 to 100 points a second, at most 20000. x to the right, y away from the start side, z up. The origin is under the middle of the obstacle, at the height of the centre of its lowest pipe; legs and feet do not count, so the floor may be below 0. The whole flight may be in it, also takeoff and landing.
     ${site}/time-attack/courses/cube-0.json (or the other course's id) has the corners of every opening in this frame. Turn and move your own coordinates into it.
   - details: up to 20 short facts that other builders would like to know, names up to 40 characters, values up to 200. source: up to 300.

5. Check it without sending:
   node send-flight.mjs flight.json --page ${b.page} --check
   It tests whether the path really goes through the openings in order. Mostly a CHECK line means wrong axes, a wrong origin or a wrong clock: find the cause. Do not bend the numbers until it is quiet. If you cannot find it, leave the path out and tell me.

6. Upload it for review:
   node send-flight.mjs flight.json --page ${b.page}${b.key ? ` --key ${b.key.key}` : ""}
${b.key ? "" : `   It prints a link and opens it in my browser. Show me the link and the code it prints right away: I log in there and press "Allow". The program waits up to 15 minutes for that and then uploads by itself. If you only see the output of a command when it ends, run it in the background and read its output.
`}   The recording place and the camera model are removed from the upload; my files stay as they are.

7. Give me the link it prints. Tell me in a few lines what you filled in, where each fact came from and what I should check closely.

${b.key ? `The key works for ${b.key.days} days. ` : ""}More about the site, its courses and rankings as data: ${site}/llms.txt
`;
}
