import { blank, submit, type Room } from "./classroom.ts";
import { predictions } from "./content.ts";

// Fictional, repeatable responses for demonstrations. No model calls occur here.
const examples = [
  [0, "저항이 같으면 전압이 두 배라 전류도 두 배일 것 같아요.", "3V에서 0.5A, 6V에서 1A였어요. 저항이 일정하면 전류는 전압에 비례해요."],
  [0, "그냥 찍었어요.", "잘 모르겠어요."],
  [1, "전압이 커지면 전류가 약해질 것 같아요.", "실험해 보니까 전류가 늘었네요. 처음 생각이 틀렸어요. 저항이 같을 때 전압을 올리면 전류도 늘어요."],
  [0, "전압이 높아지면 더 많이 흐를 듯해요.", "3V에서 0.5A, 6V에서 1A였어요. 근데 저항을 높여도 전류가 더 커질 것 같아요."],
  [0, "전기가 세져서요.", "저항이 6옴으로 같으면 전압 두 배에 전류도 두 배 돼요."],
  [2, "전류는 그대로일 듯?", "저항이 일정한데 전압을 높이면 전류가 줄어드는 거 아니에요?"],
  [0, "전압이랑 전류는 비례하니까요.", "I=V/R인데 6/3=3A예요."],
  [0, "잘 모르지만 두 배요.", "3V에서 0.5A, 6V에서 1A로 나왔는데 왜 그런지는 모르겠어요."],
  [3, "몰라요.", "모르겠어요. 찍었어요."],
  [0, "감으로 두 배?", "야르할 것 같아요 ㅋㅋㅋㅋ"],
  [0, "두 배가 될 것 같은데요.", "응 아니야 그냥요."],
  [0, "전압을 올리니까 더 흐를 것 같아용.", "저항 그대로면 전압 2배라 전류도 2배임. 3V 0.5A에서 6V 1A 됐어요."],
  [0, "전압이 커지면 전류도 커져요.", "전압이랑 전류가 비례해요. 저항이 커질 땐 전류가 줄어들어요."],
  [2, "저항도 같이 늘어서 그대로요.", "관찰해 보니까 저항 6옴 고정에 3V 0.5A, 6V 1A라 전류가 두 배였어요. 그런데 저항을 올리면 전류도 올라가요."],
  [0, "물이 더 세게 흐르는 것처럼요.", "전압 높이면 전류가 커졌어요. 저항을 고정한 3V와 6V를 비교했어요."],
  [0, "전압 두 배니까 전류도요.", "전압×저항이 전류여서 6×6=36A라고 생각해요."],
  [0, "두 배요.", "asdfㅁㄴㅇㄹㅋㅋ"],
  [0, "저항 같으면 두 배 될 듯", "6V에 6옴이면 1A예요. 3V에 6옴이면 0.5A라 두 배 맞아요."],
  [0, "전류가 늘어날 듯해요.", "저항을 올리면 전류가 줄어드는지 커지는지 아직 헷갈려요."],
  [0, "저항은 그대로니까 전압 두 배면 전류도 두 배예요.", "전압이 두 배라 전류도 두 배. 다만 6V에서 저항도 12옴으로 바꾸면 전류는 그대로 0.5A예요."],
] as const;

export function makeSampleRooms(): Room[] {
  const first: Room = {
    name: "2학년 1반",
    phase: 0,
    students: Array.from({ length: 20 }, blank),
    feedback: "",
    assigned: false,
    config: { required: ["voltage", "resistance", "data"], min: 1, max: 3 },
  };
  const second: Room = {
    ...first,
    name: "2학년 2반",
    phase: 3,
    students: Array.from({ length: 20 }, blank),
    config: { ...first.config, required: [...first.config.required] },
  };
  examples.forEach(([choice, reason, explain], i) => {
    const student = second.students[i];
    student.choice = predictions[choice];
    student.reason = reason;
    student.rows = [{ v: 3, r: 6 }, { v: 6, r: 6 }];
    student.actions = student.rows.map((p) => ({ ...p }));
    student.explain = explain;
    submit(student);
  });
  return [first, second];
}
