export type Lang = "en" | "ko";

const text = {
  en: {
    sample: "Sample report",
    sampleNote: "Fictional person. The analysis was run on a sample document, not on real user data.",
    titles: "Job titles",
    statements: (all: number, matched: number) => `${all} work statements, ${matched} matched to skills`,
    occupations: "Top occupations",
    occupationsNote: "How the work divides between occupations.",
    skills: "Top 7 skills",
    skillsNote: "Share of all skill evidence found in the documents.",
    other: "Other occupations",
    why: "Why",
    evidence: "Evidence",
    samples: { en: "Data analyst sample", ko: "Purchasing sample (Korean resume)" },
  },
  ko: {
    sample: "예시 리포트",
    sampleNote: "가상의 인물입니다. 실제 사용자 자료가 아니라 예시 문서를 분석한 결과입니다.",
    titles: "직함",
    statements: (all: number, matched: number) => `업무 문장 ${all}개 중 ${matched}개가 스킬에 연결됨`,
    occupations: "상위 직업",
    occupationsNote: "업무가 어떤 직업들로 나뉘는지 보여 줍니다.",
    skills: "상위 7개 스킬",
    skillsNote: "문서에서 찾은 전체 스킬 근거 가운데 차지하는 비율입니다.",
    other: "기타 직업",
    why: "이유",
    evidence: "근거",
    samples: { en: "데이터 분석가 예시", ko: "구매 담당자 예시 (한국어 이력서)" },
  },
};

export const t = (lang: Lang) => text[lang];
