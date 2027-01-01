// "2 people, frame by frame from the video (1 with an AI)": who timed a flight, in the words of the page.
export const timedBy = (f: { people: number; with_ai: number; checked: number }, T: Record<string, string>) => {
  const more = [f.with_ai && T.withAi.replace("{n}", String(f.with_ai)), f.checked && T.checkedBy.replace("{n}", String(f.checked))].filter(Boolean);
  return T.measured.replace("{n}", String(f.people)) + (more.length ? ` (${more.join(", ")})` : "");
};
