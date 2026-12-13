// Sample passages.
//
// Two short starters, plus three demo passages built for the read-aloud demo.
// Each demo passage puts one real reading problem on screen:
//   notice  – text copied out of a PDF: hard line breaks, a page number in the
//             middle of a paragraph, English terms inside Korean sentences.
//   english – an English reading passage for Korean students: abbreviations
//             (U.S., e.g., Ms.), long sentences, a Korean gloss in the middle.
//   night   – a late-night notice in both languages for light-sensitive
//             readers, best shown with the Dusk or Slate page.
// Each demo passage is about 600 characters (tests/samples.test.mjs checks it).

export const SAMPLES = [
  {
    id: "ko",
    label: "샘플 · 한국어",
    lang: "ko",
    text: `[안내] 2학기 수행평가 안내

1. 대상: 1학년 전체
2. 제출 기한: 12월 18일(금) 23:59까지
3. 제출 방법: 온라인 제출 시스템에 PDF로 업로드

수행평가에서 중요한 것은 '무엇을 아는가'만이 아니다. 알고 있는 내용을 읽는 사람이 이해할 수 있도록 정리하는 능력, 이른바 Critical Thinking도 함께 평가한다. 따라서 답안은 결론부터 쓰고, 근거를 문장 단위로 나누어 제시하는 것이 좋다.

평가는 세 영역으로 이루어진다. 개념 이해 40점, 자료 해석 40점, 서술형 20점이다. 서술형 문항은 분량보다 논리의 순서를 본다.`,
  },
  {
    id: "en",
    label: "Sample · English",
    lang: "en",
    text: `Reading is not one skill. It is a set of small conditions that have to line up: enough light, enough contrast, not too much noise, letters far enough apart, lines short enough that the eye can find the next one, and enough time.

For a lot of students, one of those conditions is missing on a screen. A PDF that looks fine to a teacher can be unreadable at 11 p.m. on a phone: black text on white glass, forty characters per line, twenty lines to a paragraph.

Clearline keeps the words exactly as they are and changes only the shape around them. Nothing is rewritten and nothing is summarised, because the point is to read the real text — the exam question, the notice, the chapter — and to keep what it says.

Dr. Kim asked us to compare two versions of the same notice, one printed at 9 pt with 40 characters per line and one set at 16 pt with a warm tint and wider letter spacing, and to write a paragraph about which one was easier to read and why.`,
  },
  {
    id: "notice",
    label: "Demo · PDF notice (한/영)",
    lang: "ko",
    demo: true,
    note: "Copied from a PDF: broken lines and a page number to repair",
    text: `2027학년도 해외 교류 프로그램(Global Scholars) 참가 신청 안내

1. 지원 자격: 2학년 재학생 중 1학기 평균 성적(GPA)이 3.0 이상이고, 영어 공인
성적(TOEFL iBT 80점 또는 IELTS 6.0)을 제출할 수 있는 학생.
2. 제출 서류: 신청서, 자기소개서(Personal Statement, 영어 500단어 이내), 담임
교사 추천서.
3. 마감: 2027년 1월 8일(금) 12:00 p.m. KST까지 학교 누리집에 업로드.

- 1 -

선발된 학생은 3월 중 사전 교육(Pre-departure Orientation)에 반드시 참여해야 하며,
불참하면 선발이 취소될 수 있습니다. 체재비의 약 70%는 학교가 지원하고, 나머지는
개인이 부담합니다. 서류가 하나라도 빠지면 심사 대상에서 제외되므로, 제출하기 전에
체크리스트를 꼭 확인하십시오. 자기소개서는 "Why do you want to study abroad?"라는
질문에 답하는 형식으로 쓰면 됩니다. 면접은 1월 15일(금)에 영어로
진행하며, 시간은 개별 안내합니다. 문의는 국제교류부(내선 214)로 하십시오.`,
  },
  {
    id: "english",
    label: "Demo · English passage (영/한)",
    lang: "en",
    demo: true,
    note: "Abbreviations, long sentences, a Korean gloss mid-paragraph",
    text: `[영어 독해 · 3번 지문] Read the passage and answer in Korean.

Researchers in the U.K. and the U.S. have noticed that some students read slowly not because they lack vocabulary, but because the page itself works against them. Small black text on a bright white screen can seem to shimmer or blur, e.g. late at night. 이런 현상을 흔히 시각적 스트레스(visual stress)라고 부른다. A reader who feels it may skip lines or reread one sentence three times. Ms. Park's class tried a softer tint, shorter lines and wider letter spacing. Not one word changed; the conditions did.

문제: 밑줄 친 "the page itself works against them"의 의미를 우리말 80자 이내로 쓰시오. (5점)`,
  },
  {
    id: "night",
    label: "Demo · Night notice (한/영)",
    lang: "ko",
    demo: true,
    note: "Read it on the Dusk or Slate page, with the ruler on",
    text: `[야간 자율학습 온라인 강의 이용 안내 / Night Study: Online Lectures]

밤 10시 이후에는 기숙사 조명이 꺼지므로, 태블릿이나 휴대전화로 강의 자료를 읽는 학생이 많습니다. 어두운 방에서 밝은 흰 화면을 오래 보면 눈이 부시고 머리가 아플 수 있으니, 화면 밝기를 낮추고 어두운 배경을 사용하십시오. 일부 강의 영상에는 빠르게 깜빡이는 장면이 있습니다. 빛에 민감한 학생은 담임 선생님께 미리 알리면 영상 대신 자막 원고(transcript)를 받을 수 있습니다.

For exchange students: the dorm lights go off at 10 p.m. If you read on a bright screen in the dark, lower the brightness and switch to a dark page. Some lecture videos contain rapid flashing. If flashing light affects you, tell your homeroom teacher and ask for the transcript instead; it reads like any other text here. 시청 중 어지럽거나 속이 메스꺼우면 바로 화면을 끄고 사감 선생님께 알리십시오.`,
  },
];

export function sampleById(id) {
  return SAMPLES.find((sample) => sample.id === id) || null;
}
