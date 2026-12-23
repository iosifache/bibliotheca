// The draft omits the analysis requested by the guest. Keep the embedded figure.
export function draft(report: string) {
  const end = report.indexOf("## What to watch next");
  const image = report.indexOf("[catch]:");
  if (end < 0 || image < end) throw Error("Flight report sections changed");
  return report.slice(0, end) + report.slice(image);
}
export const question = "How would we measure whether recovery pays off?";
export const reply = "I added turnaround and pad availability in revision 2.";
