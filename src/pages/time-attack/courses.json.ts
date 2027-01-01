// The courses for the Worker: it checks an entry against this list, and makes /api/courses and /api/ranking from it.
import { courses } from "../../lib/courses";
import { brief } from "../../lib/public";
export const GET = () => new Response(JSON.stringify(courses.map((c) => ({ id: c.id, name: c.name, public: brief(c) }))));
