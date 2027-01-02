// The courses as data for other people's programs and agents: /api/courses, /api/courses/ID and /llms.txt. English only.
import { geometry, isNew, letters, setOf, type Course } from "./courses";
/** The rules of the course pages (views/Course.astro) in short. Change them together. */
export const RULES = [
  "Your own AI: the drone is flown by an AI controller that the entrant or their team built. Any drone, computer and method. tAInyPilot is Saqoosha's own system; it is not available to others and not needed.",
  "No human pilot: from the first opening to the last, nobody touches the sticks. A person may start the flight and may always stop it.",
  "Fly the openings of each lap in order. A lap with a missed opening does not count.",
  "A lap runs from one pass through the first opening to the same pass a lap later. The first lap after takeoff does not count, so fly at least four. The best laps in a row after it count, all from one flight.",
  "Two uncut videos at real speed: the drone's own picture (DVR) from takeoff to landing, and a view from outside. The laps are measured in the DVR. Film from outside so that the obstacle and the whole path of the drone fill the picture, at 60 frames a second if possible; this is advice, not a rule.",
  "Two members of the Discord server measure each flight without knowing each other's result, three if it would be the fastest. A member may let an AI of their own measure, and then checks its pictures before sending the result. Nobody measures their own flight, and at most one of those who agree may race on the same course. Once somebody has measured on their own (two for a first place), the next one may check those marks instead, without seeing the time.",
  "Real flights only. Simulator runs do not count.",
];
/** What the list has of each course. Paths start at the site; the Worker makes full addresses of them. */
export const brief = (c: Course) => ({
  id: c.id, name: c.name, added: c.added, new: isNew(c), summary: c.summary.en, author: { name: c.author.name, url: c.author.url }, order: letters(c),
  page: `/time-attack/${c.id}/`, details: `/api/courses/${c.id}`, ranking: `/api/ranking/${c.id}`,
});
export const whole = (c: Course) => {
  const set = setOf(c);
  return {
    ...brief(c), status: "The rules are a draft.", rules: RULES, obstacle: { name: set.name.en, needs: set.needs.map((x) => x.en), rule: set.rule.en, how_to_build: set.page }, passes: c.order.map((s) => ({ opening: s.opening, text: s.text.en })),
    letters: "S is the start side, N the back, W left, E right, T top, B bottom. Not a real compass.",
    units: "metres. x to the right, y away from the start side, z up. The origin is under the middle of the obstacle, at the height of its lowest pipe. Legs do not count: if the obstacle stands on legs, the real floor is below z = 0. geometry.objects and geometry.openings show where the obstacle is, geometry.path is a planned line and not a flight. geometry.floor is only the half size of the drawn floor.",
    geometry: geometry("en", set, c),
  };
};
