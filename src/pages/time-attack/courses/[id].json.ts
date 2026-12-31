// One course as data. The Worker gives it out as /api/courses/ID; tools/send-flight.ts and the figure of a flight read it here.
import { courses } from "../../../lib/courses";
import { whole } from "../../../lib/public";
export const getStaticPaths = () => courses.map((c) => ({ params: { id: c.id }, props: { c } }));
export const GET = ({ props: { c } }: { props: { c: (typeof courses)[number] } }) => new Response(JSON.stringify(whole(c)));
