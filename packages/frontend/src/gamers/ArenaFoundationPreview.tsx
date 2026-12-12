import "./arena-foundation-preview.css";

const sections = ["GLADIATORS", "CHALLENGERS", "ARENA", "CHAMPIONS BOARD"] as const;

const arenaItems = ["HOOMA ARENA", "SPORTS VENUES", "HOOMA STREAM"] as const;
const boardItems = ["HOOMA CHAMPIONS", "RISING STARS", "NEW TALENTS"] as const;

/** Internal visual foundation. Deliberately not exported by the frontend package or router. */
export function ArenaFoundationPreview() {
  return (
    <main className="arena-foundation-preview" aria-label="Arena foundation preview">
      <header className="arena-foundation-heading">
        <span className="arena-foundation-eyebrow">SPORTING COMPETITION</span>
        <h1>HOOMA ARENA</h1>
        <p>Discover · Challenge · Compete · Achieve</p>
      </header>

      <nav className="arena-foundation-primary" aria-label="Arena sections">
        {sections.map((section, index) => (
          <div className={index === 2 ? "is-current" : ""} key={section}>
            <span aria-hidden="true">0{index + 1}</span>
            <strong>{section}</strong>
          </div>
        ))}
      </nav>

      <section className="arena-foundation-group" aria-labelledby="arena-group-title">
        <div className="arena-foundation-group-heading">
          <div>
            <span className="arena-foundation-eyebrow">DISCOVER COMPETITION</span>
            <h2 id="arena-group-title">ARENA</h2>
          </div>
          <span className="arena-foundation-status">FOUNDATION</span>
        </div>
        <div className="arena-foundation-links">
          {arenaItems.map((item, index) => (
            <div className={index === 0 ? "is-current" : ""} key={item}>
              <span aria-hidden="true">0{index + 1}</span>
              <strong>{item}</strong>
              {index === 0 ? <span className="arena-foundation-ready">READY</span> : null}
            </div>
          ))}
        </div>
      </section>

      <section className="arena-foundation-group" aria-labelledby="board-group-title">
        <div className="arena-foundation-group-heading">
          <div>
            <span className="arena-foundation-eyebrow">RECOGNITION & OPPORTUNITY</span>
            <h2 id="board-group-title">CHAMPIONS BOARD</h2>
          </div>
          <span className="arena-foundation-status">FOUNDATION</span>
        </div>
        <div className="arena-foundation-links">
          {boardItems.map((item, index) => (
            <div key={item}>
              <span aria-hidden="true">0{index + 1}</span>
              <strong>{item}</strong>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
