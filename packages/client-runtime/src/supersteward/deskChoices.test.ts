import { describe, expect, it } from "vite-plus/test";

import {
  deskChoiceReply,
  deskRecommendedReply,
  openDeskChoices,
  readDeskChoices,
} from "./deskChoices.ts";

const REPLY = [
  "W/S 漂移修好了。",
  "",
  "**人物形象怎么做?**",
  "- ( ) A 女性手臂 + 立绘",
  "- ( ) B 游戏里也能看见全身(推荐)",
  "",
  "2. 扩展里先做哪几样?",
  "- [ ] 多地图",
  "- [ ] 背包和倍镜 （推荐）",
].join("\n");

describe("readDeskChoices", () => {
  it("takes each question and its options out of the reply", () => {
    expect(readDeskChoices(REPLY)).toEqual({
      text: "W/S 漂移修好了。",
      questions: [
        {
          question: "人物形象怎么做?",
          multi: false,
          options: [
            { label: "A 女性手臂 + 立绘", recommended: false },
            { label: "B 游戏里也能看见全身", recommended: true },
          ],
        },
        {
          question: "扩展里先做哪几样?",
          multi: true,
          options: [
            { label: "多地图", recommended: false },
            { label: "背包和倍镜", recommended: true },
          ],
        },
      ],
    });
  });

  it("leaves a reply with ordinary lists and task lists as it is", () => {
    const text = "做了这些:\n- 修了漂移\n- [x] 加了瞄准";
    expect(readDeskChoices(text)).toEqual({ text, questions: [] });
  });
});

describe("openDeskChoices", () => {
  const read = (row: { kind: string; text?: string; streaming?: boolean }) =>
    row.kind === "assistant" ? { text: row.text ?? "", streaming: row.streaming === true } : null;
  const asked = { kind: "assistant", id: "a1", text: REPLY };

  it("is the last reply's questions until the customer says something", () => {
    expect(openDeskChoices([asked, { kind: "summary", id: "s" }], read)?.id).toBe("a1");
    expect(openDeskChoices([asked, { kind: "user", id: "u" }], read)).toBeNull();
    expect(
      openDeskChoices([asked, { kind: "assistant", id: "a2", text: "好的" }], read),
    ).toBeNull();
    expect(openDeskChoices([{ ...asked, streaming: true }], read)).toBeNull();
  });
});

describe("deskChoiceReply", () => {
  it("names the question when there are several, and skips what was left unanswered", () => {
    const { questions } = readDeskChoices(REPLY);
    expect(deskChoiceReply(questions.slice(0, 1), [{ picked: ["B"], typed: "" }])).toBe("已选:B");
    expect(
      deskChoiceReply(questions, [undefined, { picked: ["多地图"], typed: " 再加联机 " }]),
    ).toBe("「扩展里先做哪几样?」已选:多地图、再加联机");
  });
});

describe("deskRecommendedReply", () => {
  it("picks what the front desk marked, and leaves it the choice when a question has no mark", () => {
    const { questions } = readDeskChoices(REPLY);
    expect(deskRecommendedReply(questions, "你定")).toBe(
      "「人物形象怎么做?」已选:B 游戏里也能看见全身\n「扩展里先做哪几样?」已选:背包和倍镜",
    );
    const unmarked = readDeskChoices("先做哪个?\n- ( ) 甲\n- ( ) 乙").questions;
    expect(deskRecommendedReply([...questions, ...unmarked], "你定")).toBe("你定");
  });
});
