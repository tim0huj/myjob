import { label, type Contribution } from "@/app/report";
import { t, type Lang } from "@/app/text";
import { part } from "@/lib/contribution";

// A share that can be very small: "12.4%", "0.32%", "under 0.01%".
const share = (value: number, under: (text: string) => string) => {
  const percent = value * 100;
  if (percent >= 10 || percent === 0) return `${percent.toFixed(1)}%`;
  if (percent >= 0.01) return `${percent.toFixed(2)}%`;
  return under("0.01%");
};

// What this analysis added to MYJOB's data: the person's part of all career time
// learned from, their part per occupation, and what nobody had shown before.
export function ContributionCard({ contribution, lang }: { contribution: Contribution; lang: Lang }) {
  const text = t(lang).contribution;
  const number = (value: number) => value.toLocaleString(lang === "ko" ? "ko-KR" : "en-US", { maximumFractionDigits: 1 });
  const all = part(contribution.years, contribution.total_years);
  return (
    <section className="card contribution">
      <h2>{text.title}</h2>
      <p className="muted">{text.note}</p>
      <div className="contribution-head">
        <p className="contribution-value value">{share(all, text.under)}</p>
        <p>
          {contribution.analyses === 1
            ? text.first(number(contribution.total_years))
            : text.headline(number(contribution.analyses), number(contribution.years), number(contribution.total_years))}
        </p>
      </div>

      {contribution.occupations.length > 0 && (
        <>
          <p className="label">{text.byOccupation}</p>
          <ol className="bars">
            {contribution.occupations.map((item) => {
              const mine = part(item.years, item.total_years);
              return (
                <li key={item.id}>
                  <div className="bar-head">
                    <span>{label(item, lang)}</span>
                    <span className="value">{share(mine, text.under)}</span>
                  </div>
                  <div className="track">
                    <div className="bar" style={{ width: `${Math.max(mine * 100, 1)}%` }} />
                  </div>
                  <p className="why">
                    {item.analyses === 1
                      ? text.firstOccupation(number(item.years))
                      : text.occupationFacts(number(item.years), number(item.total_years), number(item.analyses))}
                  </p>
                </li>
              );
            })}
          </ol>
        </>
      )}

      <ul className="contribution-facts">
        <li>
          <span className="value">{number(contribution.first_skills)}</span>
          <strong>{text.firstSkills}</strong>
          <span>{text.ofSkills(number(contribution.skills))}</span>
        </li>
        <li>
          <span className="value">{number(contribution.new_links)}</span>
          <strong>{text.newLinks}</strong>
          <span>{text.newLinksNote}</span>
        </li>
        <li>
          <span className="value">{number(contribution.seen.skills)}</span>
          <strong>{text.reached}</strong>
          <span>{text.ofMap(number(contribution.map.skills))}</span>
        </li>
      </ul>

      {contribution.first_skill_names.length > 0 && (
        <p className="contribution-names">
          <strong>{text.firstSkillNames}</strong> {contribution.first_skill_names.join(" · ")}
          {contribution.first_skills > contribution.first_skill_names.length &&
            ` ${text.more(number(contribution.first_skills - contribution.first_skill_names.length))}`}
        </p>
      )}
      {contribution.new_link_examples.length > 0 && (
        <p className="contribution-names">
          <strong>{text.newLinkNames}</strong>{" "}
          {contribution.new_link_examples.map((link) => `${link.occupation} ↔ ${link.skill}`).join(" · ")}
          {contribution.new_links > contribution.new_link_examples.length &&
            ` ${text.more(number(contribution.new_links - contribution.new_link_examples.length))}`}
        </p>
      )}
      <p className="muted small">{text.privacy}</p>
    </section>
  );
}
