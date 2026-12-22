import { courseLinks } from "@/lib/monetize";

// Course searches for one skill on the learning sites the site has an affiliate link
// for (lib/monetize.ts). Nothing when none is set. rel="sponsored" tells search engines
// these are paid links.
export function CourseLinks({ skill, label }: { skill: string; label: string }) {
  const links = courseLinks(skill);
  if (links.length === 0) return null;
  return (
    <span className="course-links">
      <span className="muted">{label}:</span>
      {links.map((link) => (
        <a key={link.id} href={link.href} target="_blank" rel="sponsored noopener">
          {link.name}
        </a>
      ))}
    </span>
  );
}
