// The courses for the Worker: it checks an entry against this list, and makes /api/courses and /api/ranking from it.
// best: the fastest three laps on the built board. own: our own results, for the ranking.
import { board, courses } from "../../lib/courses";
import { brief } from "../../lib/public";
export const GET = () => new Response(JSON.stringify(courses.map((c) => ({
  id: c.id, name: c.name, best: Number(board(c, "3")[0]?.time) || null, public: brief(c),
  own: c.results.map((r) => ({ builder: r.builder, drone: r.drone, date: r.date, times: r.times, timing: r.timing, computer: r.computer.en, sensors: r.sensors.en, knows: r.knows.en })),
}))));
