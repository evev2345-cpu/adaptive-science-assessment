import { useEffect, useState } from "react";
import type { Room, Student } from "./classroom.ts";
import { ids, concepts, predictions } from "./content.ts";
import {
  rubricRevision,
  type Evidence,
  type Mark,
  type Poe,
} from "./engine.ts";
import type { Attempt } from "./attempt.ts";

export type Audience = "student" | "teacher";
export class ApiRequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

const validMarks = new Set<Mark>([
  "정성적 근거",
  "근거 있음",
  "근거 부족",
  "계산 실수",
  "개념 오류 의심",
  "판독 불가",
]);

export function isEvidence(value: unknown): value is Evidence {
  if (!value || typeof value !== "object") return false;
  const e = value as Record<string, unknown>;
  return (
    typeof e.id === "string" &&
    (ids as readonly string[]).includes(e.id) &&
    typeof e.mark === "string" &&
    validMarks.has(e.mark as Mark) &&
    typeof e.prompt === "string" &&
    typeof e.response === "string" &&
    (e.correct === null || typeof e.correct === "boolean")
  );
}

export function isDiagnosisLog(value: unknown): value is Evidence[] {
  if (!Array.isArray(value) || value.length !== ids.length) return false;
  if (!value.every(isEvidence)) return false;
  const seen = new Set(value.map((e) => e.id));
  return ids.every((id) => seen.has(id));
}

const unsafeInternalPattern =
  /econnrefused|etimedout|enotfound|fetch failed|syntaxerror|typeerror|referenceerror|stack|traceback|exception|upstream|internal|secret|api[_ -]?key|token|bearer|sql|http:\/\/|https:\/\/|127\.0\.0\.1|localhost:\d+/i;

function isSafeTeacherMessage(raw: unknown): raw is string {
  if (typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 120) return false;
  if (!/[가-힣]/.test(trimmed)) return false;
  if (unsafeInternalPattern.test(trimmed)) return false;
  return true;
}

export function formatApiError(
  status: number,
  rawError: unknown,
  audience: Audience,
): string {
  const code = status >= 500 ? ` (${status})` : "";
  if (isSafeTeacherMessage(rawError)) {
    return audience === "student"
      ? `${rawError.trim()} 잠시 후 다시 제출하거나 선생님께 문의해 주세요.`
      : rawError.trim();
  }
  if (audience === "student") {
    return `AI 응답을 확인할 수 없습니다${code}. 잠시 후 다시 제출하거나 선생님께 문의해 주세요.`;
  }
  return `AI 서버 응답을 확인할 수 없습니다${code}. 연결 상태를 확인하거나 테스트용 Mock AI로 전환해 주세요.`;
}

function invalidShapeMessage(audience: Audience): string {
  return audience === "student"
    ? "AI 응답 형식을 확인할 수 없습니다. 잠시 후 다시 제출하거나 선생님께 문의해 주세요."
    : "AI 서버 응답 형식이 올바르지 않습니다. 연결 상태를 확인하거나 테스트용 Mock AI로 전환해 주세요.";
}

export async function request(
  path: string,
  body?: object,
  audience: Audience = "teacher",
) {
  let res: Response;
  try {
    res = await fetch("/api/local/" + path, {
      method: body ? "POST" : "GET",
      headers: { "X-Science-Lab": "1", "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error(
      audience === "student"
        ? "AI 응답을 확인할 수 없습니다. 잠시 후 다시 제출하거나 선생님께 문의해 주세요."
        : "AI 서버에 연결할 수 없습니다. 서버 실행 상태나 네트워크를 확인하거나 테스트용 Mock AI로 전환해 주세요.",
    );
  }
  const text = await res.text();
  let result: unknown;
  try {
    result = text ? JSON.parse(text) : undefined;
  } catch {
    result = undefined;
  }
  if (!res.ok) {
    const rawError =
      result && typeof result === "object"
        ? (result as { error?: unknown }).error
        : undefined;
    throw new ApiRequestError(formatApiError(res.status, rawError, audience), res.status);
  }
  if (result === undefined || result === null) {
    throw new Error(invalidShapeMessage(audience));
  }
  return result;
}

export async function analyze(
  model: string,
  { choice, reason, rows, explain, assessment }: Poe,
  audience: Audience = "teacher",
): Promise<Evidence[]> {
  const unique = [
    ...new Map(rows.map(({ v, r }) => [v + "-" + r, { v, r }])).values(),
  ];
  const result = await request(
    "diagnose",
    {
      model,
      input: { choice, reason, explain, rows: unique, assessment },
    },
    audience,
  );
  if (!isDiagnosisLog(result)) {
    throw new Error(invalidShapeMessage(audience));
  }
  return result;
}

export async function checkAttemptApi(
  model: string,
  input: Attempt,
  audience: Audience = "student",
): Promise<Evidence> {
  const result = await request("check", { model, input }, audience);
  if (!isEvidence(result)) {
    throw new Error(invalidShapeMessage(audience));
  }
  return result;
}
export function useTask() {
  const [busy, B] = useState(false),
    [error, E] = useState("");
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!busy) return;
    const start = Date.now();
    const timer = window.setInterval(
      () => setSeconds(Math.floor((Date.now() - start) / 1000)),
      1000,
    );
    return () => window.clearInterval(timer);
  }, [busy]);
  async function run(job: () => Promise<void>) {
    if (busy) return;
    E("");
    setSeconds(0);
    B(true);
    try {
      await job();
    } catch (e) {
      E(e instanceof Error ? e.message : "요청에 실패했습니다.");
    } finally {
      B(false);
    }
  }
  return { run, busy, error, seconds };
}
const example: Poe = {
  choice: predictions[0],
  reason: "뭔가... 그렇게 될것 같음",
  rows: [
    { v: 3, r: 6 },
    { v: 6, r: 6 },
  ],
  explain:
    "저항을 그대로 두면 전압을 올렸을때 전류도 늘어나요! 저항을 높이면 전류는 떨어질 것 같아요",
};
function Sample({ model }: { model: string }) {
  const [report, set] = useState<Evidence[]>();
  const { busy, run, error, seconds } = useTask();
  return (
    <details>
      <summary>예시 답안 테스트</summary>
      <p>
        예측 · {example.choice} — {example.reason}
        <br />
        관찰 · 6 Ω에서 3 V → 0.5 A, 6 V → 1 A<br />
        설명 · {example.explain}
      </p>
      <button
        className="pale"
        disabled={busy}
        onClick={() =>
          run(async () => {
            set(undefined);
            set(await analyze(model, example));
          })
        }
      >
        {busy ? `분석 중 · ${seconds}초` : "예시 답안 분석"}
      </button>
      <small>
        학급 결과에 저장되지 않습니다. 첫 실행 시 모델을 불러오는 데 시간이 걸릴
        수 있습니다.
      </small>
      {error && <p role="alert">{error}</p>}
      {report && <Report log={report} />}
    </details>
  );
}
export function LocalSettings({
  room,
  save,
}: {
  room: Room;
  save: () => void;
}) {
  const [models, set] = useState<string[]>([]);
  const { run, busy, error } = useTask();
  if (import.meta.env.VITE_SITE_STATIC) {
    return (
      <section>
        <h2>AI 개념 진단 설정</h2>
        <p>현재 사이트는 가상 데이터와 테스트용 규칙 진단을 제공합니다. 서버 AI 연결은 준비 중입니다.</p>
      </section>
    );
  }
  return (
    <section>
      <div className="row wrap">
        <h2>AI 개념 진단 설정</h2>
        <div className="row wrap">
          <select
            aria-label="서술형 진단 모델"
            value={room.model ?? ""}
            onChange={(e) => {
              room.model = e.target.value || undefined;
              save();
            }}
          >
            <option value="">Mock AI · 테스트용</option>
            {[...new Set([...models, ...(room.model ? [room.model] : [])])].map(
              (m) => (
                <option key={m} value={m}>
                  {m.startsWith("google:") ? "Gemma 4 31B · 한도 시 26B" : m}
                </option>
              ),
            )}
          </select>
          <button
            className="pale"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const raw = await request("models", undefined, "teacher");
                if (
                  !Array.isArray(raw) ||
                  !raw.every((m) => typeof m === "string")
                ) {
                  throw Error(
                    "AI 모델 목록 형식이 올바르지 않습니다. 연결 상태를 확인하거나 테스트용 Mock AI로 전환해 주세요.",
                  );
                }
                const list: string[] = raw;
                set(list);
                if (!list.length)
                  throw Error(
                    import.meta.env.VITE_SITE_GOOGLE
                      ? "AI Studio 연결이 아직 설정되지 않았습니다. 비밀값 등록 후 다시 확인하세요."
                      : "사용 가능한 로컬 AI 모델이 없습니다. PowerShell에서 ollama list를 확인하세요.",
                  );
              })
            }
          >
            {busy ? "확인 중…" : import.meta.env.VITE_SITE_GOOGLE ? "AI Studio 연결 확인" : "Ollama 모델 찾기"}
          </button>
        </div>
      </div>
      {error ? (
        <div role="alert" className="row wrap">
          <span>{error}</span>
          {room.model && (
            <button
              type="button"
              className="pale compact-btn"
              onClick={() => {
                room.model = undefined;
                save();
              }}
            >
              테스트용 Mock AI로 전환
            </button>
          )}
        </div>
      ) : (
        models.length > 0 && (
          <p role="status">
            연결 가능한 AI 모델 {models.length}개를 찾았습니다.{" "}
            {room.model
              ? "선택한 모델로 예시 답안을 분석해 보세요."
              : "목록에서 사용할 모델을 선택하세요."}
          </p>
        )
      )}
      <p>
        {room.model
          ? import.meta.env.VITE_SITE_GOOGLE
            ? "새 설명을 제출하면 예측과 설명, 측정값을 Google AI Studio의 Gemma 4로 전송합니다. API 키는 서버에서만 사용합니다. 기존 답안은 아래 응답 이력에서 개별 재진단할 수 있습니다."
            : "새 설명을 제출하면 이 PC의 Ollama로 예측과 설명, 측정값을 보냅니다. 기존 답안은 아래 응답 이력에서 개별 재진단할 수 있습니다."
          : import.meta.env.VITE_SITE_GOOGLE
            ? "AI Studio 연결을 확인하고 모델을 선택하세요. 선택 전에는 테스트용 규칙으로 진단합니다."
            : "Ollama를 실행하고 모델을 찾은 뒤 선택하세요. 선택 전에는 테스트용 규칙으로 진단합니다."}{" "}
        {room.model
          ? "후속·보충 응답은 같은 개념의 이력과 함께 분석합니다. 정답 여부는 문항 은행으로 확인합니다."
          : "선택형 문항은 답과 이유를 규칙으로 채점합니다."}
      </p>
      {room.model && <Sample key={room.model} model={room.model} />}
    </section>
  );
}
function Report({ log, previous }: { log: Evidence[]; previous?: Evidence[] }) {
  return (
    <>
      <h4>서술형 진단 · {log[0]?.model ?? "Mock AI (테스트용)"}</h4>
      {log[0]?.model && log[0].revision !== rubricRevision && (
        <p>이전 진단 기준으로 분석한 기록입니다.</p>
      )}
      {log.slice(0, ids.length).map((e) => (
        <div key={e.id} className="finding">
          <strong>
            {concepts[e.id].label} <small>[{e.id}]</small>
          </strong>{" "}
          ·{" "}
          {e.correct !== null && (
            <>
              {e.id === "voltage" ? "예측 " : "계산 "}
              {e.correct ? "정답" : "오답"} ·{" "}
            </>
          )}
          {e.stage && e.stage + " 근거 · "}
          {previous && (
            <small>
              이전 {previous.find((old) => old.id === e.id)?.mark} →{" "}
            </small>
          )}
          {e.mark}
          {(e.model || e.calculation) && (
            <>
              <p>{e.response ? "“" + e.response + "”" : "인용할 근거 없음"}</p>
              <small>{e.note}</small>
            </>
          )}
        </div>
      ))}
    </>
  );
}
export type Diagnose = (student: Student) => Promise<void>;
export function Review({
  s,
  room,
  diagnose,
}: {
  s: Student;
  room: Room;
  diagnose: Diagnose;
}) {
  const { run, busy, error, seconds } = useTask();
  return (
    <>
      {room.model && room.phase !== 4 && (
        <button
          className="pale"
          disabled={busy}
          onClick={() => run(() => diagnose(s))}
        >
          {busy ? `AI 분석 중 · ${seconds}초` : "AI로 다시 진단"}
        </button>
      )}
      {error && <p role="alert">{error} 기존 결과를 유지했습니다.</p>}
      <details>
        <summary>상세 진단 근거 보기</summary>
        <Report log={s.log} previous={s.prior?.at(-1)} />
      </details>
      {s.prior?.map((log, i) => (
        <details key={i}>
          <summary>이전 진단 {i + 1}</summary>
          <Report log={log} />
        </details>
      ))}
    </>
  );
}
