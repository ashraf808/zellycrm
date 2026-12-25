// The one door to a language model. The gateway behind it chooses the host, counts what a call costs, and asks a second host when the first one is slow or down.
// Nothing here knows a provider. src/agents/gateway.ts builds it, and the tests put a stand-in in its place.

/** One thing that was said, in order. Text that came from outside the company is marked, and the rules tell the model that it gives no orders. */
export interface Said { by: 'person' | 'model' | 'tool'; text: string; /** The number of the call that this answers. */ callId?: string; calls?: readonly ToolCall[] }
export interface Tool { name: string; about: string; input: Record<string, unknown> }
export interface ToolCall { id: string; name: string; input: unknown }
export interface Thought {
  /** Which customer and which kind of work pays for it. */
  tenantId: string; work: string; runId?: string;
  /** small: short and cheap work, such as reading one message. large: planning and writing. */
  size: 'small' | 'large';
  /** What always holds. It comes first, so that a host can keep it ready between calls. */
  rules: string;
  talk: readonly Said[];
  tools?: readonly Tool[];
  /** The answer has to be JSON of this shape. */
  gives?: Record<string, unknown>;
  most?: number;
  /** Called with each piece of the text as it comes. */
  onText?(piece: string): void;
}
export interface Thinks { text: string; /** Set when gives was asked for and the answer fits. */ given?: unknown; calls: readonly ToolCall[]; model: string; host: string; tokensIn: number; tokensKept: number; tokensOut: number; cost: number }
export interface Models { think(t: Thought): Promise<Thinks>; /** Numbers that say what a text is about, for searching memories. */ embed?(tenantId: string, texts: readonly string[]): Promise<readonly number[][]> }
declare module './action.ts' { interface Ports { models?: Models } }
