import type { CoursePlanSection } from "../types";

/**
 * Renvoie l'id de la section du plan couvrant une page, ou "" si la page est
 * hors de toute section. Fonction pure, sans dependance React Native, pour
 * pouvoir etre testee en isolation. En cas de chevauchement, la premiere
 * section declaree gagne.
 */
export function sectionIdForPage(
  sections: CoursePlanSection[],
  pageNumber: number
): string {
  const found = sections.find(
    (s) => pageNumber >= s.pageStart && pageNumber <= s.pageEnd
  );
  return found ? found.id : "";
}
