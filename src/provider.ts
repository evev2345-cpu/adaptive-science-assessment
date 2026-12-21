import type { Poe, Evidence } from "./engine.ts";
import type { Question } from "./bank.ts";
export type Retriever = {
  search(
    query: string,
    standard: string,
  ): Promise<{ source: string; excerpt: string; conceptId: string }[]>;
};
export interface AIProvider<Async extends boolean = true> {
  diagnose(input: Poe): Async extends true ? Promise<Evidence[]> : Evidence[];
  check(
    question: Question,
    result: string,
    reason: string,
    context?: import("./attempt.ts").Context,
  ): Async extends true ? Promise<Evidence> : Evidence;
}
