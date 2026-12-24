// Korean names for the occupations people ask about most, so that the 10-second check
// (/jobs) works for Korean titles before the full Korean names (KSCO/KECO) are loaded.
// Each entry points to one occupation in the map; `also` lists other common ways to say it.
// The English name and ISCO-08 code are copied from the map (release map-v4) to check the id
// and to colour the popular list by AI type without asking the database.
export type KoOccupation = { id: string; isco: string; en: string; ko: string; also?: string[] };

export const KO_OCCUPATIONS: KoOccupation[] = [
  { id: "occ_002841", isco: "2411", en: "accountant", ko: "회계사", also: ["공인회계사", "회계 담당자", "회계"] },
  { id: "occ_001120", isco: "2411", en: "tax advisor", ko: "세무사", also: ["세무 상담"] },
  { id: "occ_000341", isco: "2411", en: "financial auditor", ko: "회계 감사인", also: ["감사", "외부감사"] },
  { id: "occ_002392", isco: "3313", en: "bookkeeper", ko: "경리", also: ["장부 담당자", "경리 사무원"] },
  { id: "occ_000626", isco: "1211", en: "financial manager", ko: "재무 관리자", also: ["재무팀장", "CFO"] },
  { id: "occ_001760", isco: "2413", en: "financial analyst", ko: "재무 분석가", also: ["애널리스트", "증권 애널리스트"] },
  { id: "occ_000608", isco: "4211", en: "bank teller", ko: "은행 창구 직원", also: ["은행원", "텔러"] },
  { id: "occ_001767", isco: "3312", en: "loan officer", ko: "대출 심사역", also: ["대출 담당자"] },
  { id: "occ_002792", isco: "3321", en: "insurance underwriter", ko: "보험 언더라이터", also: ["보험 심사역"] },
  { id: "occ_001973", isco: "3321", en: "insurance broker", ko: "보험 중개인", also: ["보험 설계사", "보험설계사"] },
  { id: "occ_001755", isco: "2221", en: "nurse responsible for general care", ko: "간호사", also: ["일반 간호사", "병동 간호사"] },
  { id: "occ_001407", isco: "2211", en: "general practitioner", ko: "의사", also: ["일반의", "가정의학과 의사", "내과 의사"] },
  { id: "occ_001541", isco: "2262", en: "pharmacist", ko: "약사" },
  { id: "occ_002548", isco: "2261", en: "dental hygienist", ko: "치과위생사" },
  { id: "occ_000009", isco: "2264", en: "physiotherapist", ko: "물리치료사" },
  { id: "occ_001463", isco: "2269", en: "radiographer", ko: "방사선사" },
  { id: "occ_000252", isco: "5322", en: "home care aide", ko: "요양보호사", also: ["재가 요양보호사", "간병인"] },
  { id: "occ_000929", isco: "2635", en: "social worker", ko: "사회복지사" },
  { id: "occ_001032", isco: "2634", en: "psychologist", ko: "심리상담사", also: ["심리학자", "상담사", "임상심리사"] },
  { id: "occ_000057", isco: "2341", en: "primary school teacher", ko: "초등학교 교사", also: ["초등교사", "교사", "선생님"] },
  { id: "occ_001182", isco: "2330", en: "secondary school teacher", ko: "중고등학교 교사", also: ["중학교 교사", "고등학교 교사", "중등교사"] },
  { id: "occ_001067", isco: "2342", en: "early years teacher", ko: "유치원 교사", also: ["어린이집 교사", "보육교사"] },
  { id: "occ_001119", isco: "2359", en: "tutor", ko: "과외 교사", also: ["학원 강사", "강사", "튜터"] },
  { id: "occ_001209", isco: "2622", en: "librarian", ko: "사서" },
  { id: "occ_001863", isco: "2611", en: "lawyer", ko: "변호사" },
  { id: "occ_000107", isco: "2612", en: "judge", ko: "판사" },
  { id: "occ_001798", isco: "3411", en: "legal assistant", ko: "법률 사무원", also: ["법무 보조", "패러리걸"] },
  { id: "occ_000631", isco: "2619", en: "legal consultant", ko: "법무 담당자", also: ["사내 법무", "법률 자문"] },
  { id: "occ_002884", isco: "2512", en: "software developer", ko: "소프트웨어 개발자", also: ["개발자", "프로그래머", "백엔드 개발자", "SW 개발자"] },
  { id: "occ_002401", isco: "2513", en: "web developer", ko: "웹 개발자", also: ["프론트엔드 개발자", "프런트엔드 개발자"] },
  { id: "occ_000414", isco: "2511", en: "data engineer", ko: "데이터 엔지니어" },
  { id: "occ_002580", isco: "2511", en: "data analyst", ko: "데이터 분석가", also: ["데이터 애널리스트"] },
  { id: "occ_000482", isco: "2511", en: "data scientist", ko: "데이터 과학자", also: ["데이터 사이언티스트"] },
  { id: "occ_000214", isco: "2519", en: "software tester", ko: "소프트웨어 테스터", also: ["QA", "QA 엔지니어"] },
  { id: "occ_001945", isco: "2522", en: "ICT system administrator", ko: "시스템 관리자", also: ["서버 관리자", "인프라 엔지니어"] },
  { id: "occ_002529", isco: "2523", en: "ICT network engineer", ko: "네트워크 엔지니어" },
  { id: "occ_001854", isco: "2513", en: "user interface designer", ko: "UI 디자이너", also: ["UX 디자이너", "UI/UX 디자이너", "프로덕트 디자이너"] },
  { id: "occ_001312", isco: "2166", en: "graphic designer", ko: "그래픽 디자이너", also: ["디자이너", "시각 디자이너", "편집 디자이너"] },
  { id: "occ_002099", isco: "2163", en: "industrial designer", ko: "산업 디자이너", also: ["제품 디자이너"] },
  { id: "occ_001444", isco: "3432", en: "interior designer", ko: "인테리어 디자이너" },
  { id: "occ_001494", isco: "2163", en: "fashion designer", ko: "패션 디자이너" },
  { id: "occ_000896", isco: "2166", en: "animator", ko: "애니메이터" },
  { id: "occ_001277", isco: "3431", en: "photographer", ko: "사진작가", also: ["사진가", "포토그래퍼"] },
  { id: "occ_002153", isco: "2641", en: "writer", ko: "작가", also: ["콘텐츠 작가"] },
  { id: "occ_002169", isco: "2431", en: "advertising copywriter", ko: "카피라이터" },
  { id: "occ_002012", isco: "2642", en: "journalist", ko: "기자" },
  { id: "occ_001737", isco: "2642", en: "copy editor", ko: "편집자", also: ["교열 기자", "에디터"] },
  { id: "occ_000327", isco: "2643", en: "translator", ko: "번역가" },
  { id: "occ_000455", isco: "2643", en: "interpreter", ko: "통역사" },
  { id: "occ_001384", isco: "1221", en: "marketing manager", ko: "마케팅 매니저", also: ["마케터", "마케팅 팀장", "마케팅"] },
  { id: "occ_002673", isco: "1221", en: "digital marketing manager", ko: "디지털 마케터", also: ["퍼포먼스 마케터", "온라인 마케터"] },
  { id: "occ_002689", isco: "2431", en: "brand manager", ko: "브랜드 매니저" },
  { id: "occ_002358", isco: "2432", en: "public relations officer", ko: "홍보 담당자", also: ["PR 담당자", "홍보"] },
  { id: "occ_001287", isco: "2431", en: "market research analyst", ko: "시장조사 분석가", also: ["리서처"] },
  { id: "occ_002049", isco: "1221", en: "sales manager", ko: "영업 관리자", also: ["영업팀장", "영업"] },
  { id: "occ_000259", isco: "3322", en: "commercial sales representative", ko: "영업 사원", also: ["영업 담당자", "영업직"] },
  { id: "occ_000255", isco: "4225", en: "customer service representative", ko: "고객 상담원", also: ["CS 담당자", "고객센터 상담원"] },
  { id: "occ_000193", isco: "5244", en: "call centre agent", ko: "콜센터 상담원", also: ["텔레마케터"] },
  { id: "occ_001954", isco: "1223", en: "product manager", ko: "프로덕트 매니저", also: ["PM", "PO", "기획자", "서비스 기획자"] },
  { id: "occ_002337", isco: "1219", en: "project manager", ko: "프로젝트 매니저", also: ["PMO"] },
  { id: "occ_001199", isco: "2421", en: "business analyst", ko: "비즈니스 분석가", also: ["사업 기획", "전략 기획"] },
  { id: "occ_002925", isco: "1212", en: "human resources manager", ko: "인사 관리자", also: ["인사팀장", "HR 매니저"] },
  { id: "occ_002579", isco: "2423", en: "human resources officer", ko: "인사 담당자", also: ["HR 담당자", "인사", "채용 담당자", "리크루터"] },
  { id: "occ_000702", isco: "1324", en: "purchasing manager", ko: "구매 관리자", also: ["구매팀장", "구매 담당자", "구매"] },
  { id: "occ_002087", isco: "1324", en: "supply chain manager", ko: "SCM 관리자", also: ["공급망 관리자", "SCM"] },
  { id: "occ_001018", isco: "2421", en: "logistics analyst", ko: "물류 분석가", also: ["물류 담당자", "물류"] },
  { id: "occ_001220", isco: "3331", en: "import export specialist", ko: "무역 사무원", also: ["무역 담당자", "수출입 담당자"] },
  { id: "occ_001338", isco: "4110", en: "office clerk", ko: "사무원", also: ["사무직", "일반 사무"] },
  { id: "occ_000061", isco: "3343", en: "administrative assistant", ko: "사무 보조원", also: ["행정 보조", "총무"] },
  { id: "occ_001139", isco: "4120", en: "secretary", ko: "비서" },
  { id: "occ_001244", isco: "4132", en: "data entry clerk", ko: "자료 입력원", also: ["데이터 입력", "타이피스트"] },
  { id: "occ_002941", isco: "4226", en: "receptionist", ko: "안내원", also: ["리셉셔니스트", "접수원", "호텔 프런트", "호텔리어"] },
  { id: "occ_002484", isco: "2422", en: "policy officer", ko: "정책 담당 공무원", also: ["공무원", "행정직 공무원"] },
  { id: "occ_001336", isco: "1120", en: "chief executive officer", ko: "최고경영자", also: ["CEO", "대표이사", "사장"] },
  { id: "occ_002619", isco: "2142", en: "civil engineer", ko: "토목 엔지니어", also: ["토목 기사"] },
  { id: "occ_001743", isco: "2161", en: "architect", ko: "건축가", also: ["건축사"] },
  { id: "occ_001672", isco: "2151", en: "electrical engineer", ko: "전기 엔지니어", also: ["전기 기술자"] },
  { id: "occ_001088", isco: "2144", en: "mechanical engineer", ko: "기계 엔지니어", also: ["기계 설계"] },
  { id: "occ_002827", isco: "2145", en: "chemical engineer", ko: "화학 엔지니어" },
  { id: "occ_000622", isco: "2149", en: "quality engineer", ko: "품질 엔지니어", also: ["품질 관리", "QC"] },
  { id: "occ_000812", isco: "3122", en: "production supervisor", ko: "생산 관리자", also: ["생산 관리", "공장장"] },
  { id: "occ_000900", isco: "7411", en: "electrician", ko: "전기기사", also: ["전기공"] },
  { id: "occ_002838", isco: "7126", en: "plumber", ko: "배관공" },
  { id: "occ_001527", isco: "7212", en: "welder", ko: "용접공", also: ["용접사"] },
  { id: "occ_002336", isco: "9333", en: "warehouse worker", ko: "창고 작업자", also: ["물류센터 직원"] },
  { id: "occ_000018", isco: "8331", en: "bus driver", ko: "버스 기사" },
  { id: "occ_001379", isco: "8322", en: "taxi driver", ko: "택시 기사" },
  { id: "occ_002225", isco: "8321", en: "motorcycle delivery person", ko: "배달원", also: ["라이더", "배달 기사"] },
  { id: "occ_000630", isco: "5414", en: "security guard", ko: "경비원", also: ["보안 요원"] },
  { id: "occ_001089", isco: "5412", en: "police officer", ko: "경찰관", also: ["경찰"] },
  { id: "occ_001692", isco: "5411", en: "firefighter", ko: "소방관" },
  { id: "occ_000208", isco: "3434", en: "chef", ko: "셰프", also: ["요리사", "조리사"] },
  { id: "occ_002343", isco: "5132", en: "barista", ko: "바리스타" },
  { id: "occ_002602", isco: "5131", en: "waiter/waitress", ko: "서빙 직원", also: ["홀 서버", "웨이터"] },
  { id: "occ_000554", isco: "5230", en: "cashier", ko: "계산원", also: ["캐셔"] },
  { id: "occ_000145", isco: "5223", en: "shop assistant", ko: "매장 판매원", also: ["판매원", "판매직"] },
  { id: "occ_000126", isco: "5141", en: "hairdresser", ko: "미용사", also: ["헤어 디자이너"] },
  { id: "occ_002878", isco: "5111", en: "flight attendant", ko: "승무원", also: ["객실 승무원"] },
  { id: "occ_001519", isco: "4221", en: "travel agent", ko: "여행사 직원", also: ["여행 상담원"] },
  { id: "occ_001770", isco: "3334", en: "real estate agent", ko: "공인중개사", also: ["부동산 중개인"] },
  { id: "occ_000133", isco: "5311", en: "nanny", ko: "육아도우미", also: ["베이비시터"] },
  { id: "occ_001895", isco: "2631", en: "economist", ko: "경제학자", also: ["이코노미스트"] },
  { id: "occ_002113", isco: "2120", en: "statistician", ko: "통계학자", also: ["통계 분석가"] },
  // Added 2026-12-24 after the site review found common Korean titles that returned nothing
  // useful (MD, 물류 관리자, 컨설턴트 ...). Ids and ISCO codes checked against the live site.
  { id: "occ_002877", isco: "3432", en: "merchandiser", ko: "상품기획자", also: ["MD", "머천다이저", "상품 기획", "상품기획 MD"] },
  { id: "occ_000527", isco: "3323", en: "purchaser", ko: "바이어", also: ["구매 바이어", "소싱 담당자"] },
  { id: "occ_002650", isco: "1221", en: "category manager", ko: "카테고리 매니저", also: ["이커머스 MD", "카테고리 MD"] },
  { id: "occ_001620", isco: "1324", en: "logistics and distribution manager", ko: "물류 관리자", also: ["물류 매니저", "물류팀장", "유통 관리자"] },
  { id: "occ_002048", isco: "2513", en: "web content manager", ko: "콘텐츠 매니저", also: ["콘텐츠 마케터", "콘텐츠 기획자"] },
  { id: "occ_002510", isco: "1222", en: "communication manager", ko: "커뮤니케이션 매니저", also: ["SNS 담당자", "소셜미디어 매니저", "SNS 마케터"] },
  { id: "occ_000251", isco: "2432", en: "online community manager", ko: "커뮤니티 매니저", also: ["커뮤니티 운영자"] },
  { id: "occ_000979", isco: "1222", en: "advertising manager", ko: "광고 기획자", also: ["AE", "광고 AE", "광고 기획"] },
  { id: "occ_000344", isco: "3332", en: "event manager", ko: "이벤트 기획자", also: ["행사 기획자", "이벤트 플래너"] },
  { id: "occ_001320", isco: "2421", en: "business consultant", ko: "경영 컨설턴트", also: ["컨설턴트", "전략 컨설턴트"] },
  { id: "occ_002241", isco: "2431", en: "business developer", ko: "사업 개발 담당자", also: ["BD", "사업개발", "신사업"] },
  { id: "occ_001440", isco: "1223", en: "research and development manager", ko: "연구개발 관리자", also: ["R&D 매니저", "연구소장", "연구원"] },
  { id: "occ_001301", isco: "2310", en: "higher education lecturer", ko: "대학 교수", also: ["교수", "대학 강사"] },
  { id: "occ_001682", isco: "5321", en: "nurse assistant", ko: "간호조무사", also: ["간호 보조"] },
  { id: "occ_002755", isco: "2261", en: "dental practitioner", ko: "치과의사", also: ["치과 의사"] },
  { id: "occ_002819", isco: "2250", en: "general veterinarian", ko: "수의사", also: ["동물병원 의사"] },
  { id: "occ_001717", isco: "2265", en: "dietitian", ko: "영양사", also: ["임상 영양사"] },
  { id: "occ_002936", isco: "3423", en: "personal trainer", ko: "퍼스널 트레이너", also: ["트레이너", "헬스 트레이너"] },
  { id: "occ_000926", isco: "7231", en: "vehicle technician", ko: "자동차 정비사", also: ["정비사", "자동차 정비"] },
  { id: "occ_002022", isco: "8332", en: "moving truck driver", ko: "트럭 운전사", also: ["화물차 기사", "트럭 기사"] },
  { id: "occ_002982", isco: "1323", en: "construction manager", ko: "건설 현장 관리자", also: ["현장 소장", "현장 관리자", "공사 관리"] },
  { id: "occ_001950", isco: "2513", en: "digital games developer", ko: "게임 개발자", also: ["게임 프로그래머", "게임 기획자"] },
  { id: "occ_000593", isco: "2514", en: "mobile application developer", ko: "모바일 앱 개발자", also: ["앱 개발자", "iOS 개발자", "안드로이드 개발자"] },
  { id: "occ_001744", isco: "2521", en: "database administrator", ko: "데이터베이스 관리자", also: ["DBA", "DB 관리자"] },
  { id: "occ_000167", isco: "2529", en: "cyber incident responder", ko: "보안 엔지니어", also: ["정보보안", "보안 담당자", "사이버 보안"] },
  { id: "occ_000662", isco: "2512", en: "cloud engineer", ko: "클라우드 엔지니어", also: ["데브옵스", "DevOps", "SRE"] },
  { id: "occ_002090", isco: "3512", en: "ICT help desk agent", ko: "IT 헬프데스크", also: ["IT 지원", "기술 지원", "헬프데스크"] },
  { id: "occ_002279", isco: "2166", en: "3D modeller", ko: "3D 모델러", also: ["3D 디자이너"] },
  { id: "occ_003116", isco: "2654", en: "Film and Video Editors", ko: "영상 편집자", also: ["영상 편집", "비디오 에디터", "편집 PD"] },
  { id: "occ_000753", isco: "2654", en: "video and motion picture producer", ko: "영상 PD", also: ["PD", "프로듀서", "방송 PD"] },
  { id: "occ_001644", isco: "2656", en: "news anchor", ko: "아나운서", also: ["앵커"] },
  { id: "occ_002349", isco: "3313", en: "accounting assistant", ko: "회계 사무원", also: ["회계 보조", "경리 담당"] },
  { id: "occ_002126", isco: "4313", en: "payroll clerk", ko: "급여 담당자", also: ["급여 관리", "페이롤"] },
  { id: "occ_002439", isco: "3352", en: "tax inspector", ko: "세무 공무원", also: ["국세청 공무원", "세무 조사관"] },
  { id: "occ_002141", isco: "3315", en: "property appraiser", ko: "감정평가사", also: ["부동산 감정평가"] },
  { id: "occ_002264", isco: "2412", en: "investment fund manager", ko: "펀드매니저", also: ["자산운용 매니저", "운용역"] },
  { id: "occ_002791", isco: "3315", en: "loss adjuster", ko: "손해사정사", also: ["보험 손해사정"] },
  { id: "occ_001949", isco: "1420", en: "shop manager", ko: "매장 관리자", also: ["점장"] },
  { id: "occ_000418", isco: "2423", en: "labour relations officer", ko: "노무 담당자", also: ["노무사", "노무 관리"] },
  { id: "occ_002494", isco: "9111", en: "domestic cleaner", ko: "청소원", also: ["미화원"] },
  { id: "occ_001787", isco: "7232", en: "aircraft maintenance technician", ko: "항공 정비사", also: ["항공기 정비"] },
  { id: "occ_001907", isco: "3153", en: "aircraft pilot", ko: "조종사", also: ["파일럿", "기장", "부기장"] },
  { id: "occ_000006", isco: "3212", en: "medical laboratory assistant", ko: "임상병리사", also: ["임상 병리"] },
];

const BY_ID = new Map(KO_OCCUPATIONS.map((entry) => [entry.id, entry]));

export const koName = (id: string) => BY_ID.get(id)?.ko;

const squash = (value: string) => value.toLowerCase().replace(/\s+/g, "");

// Entries whose Korean or English name (or another way to say it) holds the typed words; exact names first.
export function findKo(query: string, limit = 8): KoOccupation[] {
  const q = squash(query);
  if (!q) return [];
  const scored = KO_OCCUPATIONS.flatMap((entry, index) => {
    const raw = [entry.ko, entry.en, ...(entry.also ?? [])];
    const names = raw.map(squash);
    if (names.includes(q)) return [{ entry, score: 0, index }];
    // A name that starts with the words, or has a word that does, beats one that holds them
    // inside a longer word ("마케터" in "텔레마케터").
    if (names.some((name) => name.startsWith(q))) return [{ entry, score: 1, index }];
    if (raw.some((name) => name.toLowerCase().split(/\s+/).some((word) => word.startsWith(q)))) return [{ entry, score: 2, index }];
    const hit = names.find((name) => name.includes(q) || (q.length >= 2 && q.includes(name)));
    return hit ? [{ entry, score: 3 + Math.abs(hit.length - q.length), index }] : [];
  });
  return scored.sort((a, b) => a.score - b.score || a.index - b.index).slice(0, limit).map(({ entry }) => entry);
}

// The occupations offered as one-click examples on the front page and /jobs.
export const POPULAR = [
  "occ_002841", "occ_001755", "occ_000327", "occ_002884", "occ_002580", "occ_001384",
  "occ_000057", "occ_001863", "occ_000255", "occ_001312", "occ_000900", "occ_002579",
].map((id) => BY_ID.get(id)!);
