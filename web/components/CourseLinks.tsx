import { courseLinks } from "@/lib/monetize";

// Recommended course searches for one skill (lib/monetize.ts). Affiliate links carry
// rel="sponsored", which tells search engines they are paid links.
export function CourseLinks({ skill, label }: { skill: string; label: string }) {
  const links = courseLinks(skill);
  return (
    <span className="course-links">
      <span className="muted">{label}:</span>
      {links.map((link) => (
        <a key={link.id} href={link.href} target="_blank" rel={link.affiliate ? "sponsored noopener" : "noopener"}>
          {link.name}
        </a>
      ))}
    </span>
  );
}
