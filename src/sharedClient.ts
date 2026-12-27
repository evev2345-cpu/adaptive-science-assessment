import type { Room, Student } from "./classroom.ts";

export type SharedLink = { token: string; room_id: number; student_index: number };
export type SharedSession =
  | { role: "guest" }
  | { role: "teacher"; setup: boolean; rooms: Room[]; links: SharedLink[]; teacherToken?: string }
  | { role: "student"; number: number; rooms: Room[] };

export const studentTokenKey = "science.shared.student-token";
export const teacherTokenKey = "science.shared.teacher-token";

export function storedStudentToken(): string {
  const teacherFromLink = location.hash.match(/^#teach=([A-Za-z0-9_-]{43})$/)?.[1];
  if (teacherFromLink) {
    sessionStorage.setItem(teacherTokenKey, teacherFromLink);
    history.replaceState(null, "", location.pathname + location.search);
  }
  const fromLink = location.hash.match(/^#join=([A-Za-z0-9_-]{32})$/)?.[1];
  if (fromLink) {
    sessionStorage.removeItem(teacherTokenKey);
    localStorage.setItem(studentTokenKey, fromLink);
    history.replaceState(null, "", location.pathname + location.search);
    return fromLink;
  }
  if (sessionStorage.getItem(teacherTokenKey)) return "";
  return localStorage.getItem(studentTokenKey) ?? "";
}

async function call(path: string, token: string, body?: object): Promise<any> {
  const teacherToken = token ? "" : sessionStorage.getItem(teacherTokenKey);
  const response = await fetch("/api/shared/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      "X-Science-Lab": "1",
      "Content-Type": "application/json",
      ...(token ? { "X-Student-Token": token } : {}),
      ...(teacherToken ? { "X-Teacher-Token": teacherToken } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(typeof data.error === "string" ? data.error : "공유 학급에 연결할 수 없습니다.");
  return data;
}

export const loadShared = (token: string): Promise<SharedSession> => call("session", token);
export const bootstrapShared = (rooms: Room[]): Promise<SharedSession> => call("bootstrap", "", { rooms });
export const saveSharedRoom = (roomIndex: number, room: Room) => call("room", "", { roomIndex, room });
export const saveSharedStudent = (token: string, roomIndex: number, studentIndex: number, student: Student) =>
  call("student", token, { roomIndex, studentIndex, student });
