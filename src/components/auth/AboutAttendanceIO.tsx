const PLAY_STORE_URL = "https://play.google.com/store/apps/details?id=com.attendanceio.app";

const FEATURES = [
  { title: "Mark classes in one tap", text: "Present, absent or cancelled, even when you're offline." },
  { title: "Know how many classes you can skip", text: "Your attendance % in every subject, and what you need to stay above your target." },
  { title: "Your DAU timetable", text: "Lectures, labs and tutorials with their times and classrooms." },
  { title: "Course reviews and placements", text: "Anonymous reviews from students, and this season's companies and results." },
];

/** What the app is, for people (and Google) who reach the website's sign-in page without knowing it. Not shown in the app. */
export function AboutAttendanceIO() {
  return (
    <section className="mt-8 px-2">
      <h2 className="text-base font-semibold text-foreground">The attendance tracker for DAU (DA-IICT) students</h2>
      <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
        Attendance IO is a free app that keeps track of your college attendance while you wait for the official records.
      </p>
      <ul className="mt-4 space-y-3">
        {FEATURES.map((f) => (
          <li key={f.title}>
            <h3 className="text-[13px] font-medium text-foreground">{f.title}</h3>
            <p className="text-[12.5px] leading-relaxed text-muted-foreground">{f.text}</p>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-[12.5px] leading-relaxed text-muted-foreground">
        <a href={PLAY_STORE_URL} className="text-primary underline">Get the Android app</a>
        {" or "}
        <a href="https://ai.paramsavjani.in/" className="text-primary underline">ask the AI about DAU</a>. An independent student
        project, not an official app of the university.
      </p>
    </section>
  );
}
