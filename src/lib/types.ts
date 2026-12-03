/** How the row was recorded in the spreadsheet. */
export type Flow = "in" | "out";

/**
 * What the row *means* once classified.
 *
 * The distinction that drives the whole app: an aporte leaves the account (flow
 * "out") but is not spending, and a rendimento arrives (flow "in") but is not
 * income. Only `income` and `expense` feed the cash-flow numbers; the three
 * `invest_*` buckets feed the investment screen.
 */
export type Bucket =
  | "income"
  | "expense"
  | "invest_contrib"
  | "invest_withdraw"
  | "invest_yield";

export const BUCKET_LABEL: Record<Bucket, string> = {
  income: "Entrada",
  expense: "Saída",
  invest_contrib: "Aporte",
  invest_withdraw: "Resgate",
  invest_yield: "Rendimento",
};

export interface Transaction {
  id: string;
  /** ISO date, yyyy-mm-dd. The payment date when the sheet has one: it decides
   *  which month a row belongs to. */
  date: string;
  /** When the purchase happened. Falls back to `date` when the sheet keeps only
   *  one date. Weekly views read this one: an installment paid in March was still
   *  spent in the week the card was swiped. */
  purchaseDate: string;
  description: string;
  /** Always a positive magnitude — direction lives in `flow`. */
  amount: number;
  flow: Flow;
  bucket: Bucket;
  segment: string;
  account: string;
  method: string;
  card: string | null;
  /**
   * Paid on credit — the one thing the Cartões screen counts.
   *
   * Separate from `card` because the two answer different questions: a sheet can
   * name a card on a row that was paid by pix, and it can record a credit purchase
   * with no card name at all.
   */
  credit: boolean;
  asset: string | null;
  /** Which installment this row is — "3" in a 3-of-12, or "3/12" when the sheet
   *  writes the pair in one cell. */
  installment: string | null;
  /** How many installments in total, when the sheet keeps that in its own column. */
  installmentTotal: string | null;
  note: string;
  /** Origin, so any number on screen can be traced back to a spreadsheet row. */
  sheet: string;
  row: number;
}

/** The canonical fields Pulse understands. Everything else in the sheet is ignored. */
export type Field =
  | "date"
  | "purchaseDate"
  | "description"
  | "amount"
  | "amountIn"
  | "amountOut"
  | "flow"
  | "segment"
  | "account"
  | "method"
  | "card"
  | "asset"
  | "installment"
  | "installmentTotal"
  | "note";

export const FIELD_LABEL: Record<Field, string> = {
  date: "Data",
  purchaseDate: "Data da compra",
  description: "Descrição",
  amount: "Valor",
  amountIn: "Valor (entrada)",
  amountOut: "Valor (saída)",
  flow: "Tipo (entrada/saída)",
  segment: "Segmento",
  account: "Conta",
  method: "Forma de pagamento",
  card: "Cartão",
  asset: "Ativo / classe",
  installment: "Parcela",
  installmentTotal: "Total de parcelas",
  note: "Observação",
};

export const FIELD_HINT: Partial<Record<Field, string>> = {
  date: "A data que decide o mês do lançamento: a de pagamento, quando a planilha tem as duas.",
  purchaseDate: "Opcional. Quando existe, as semanas são contadas pela compra, não pelo pagamento.",
  amount: "Uma coluna só, com sinal ou com a coluna de tipo ao lado.",
  amountIn:
    "Só para planilhas com duas colunas de valor: aqui vai a que recebe o que entra. Se existe uma coluna de valor única, deixe em branco.",
  amountOut:
    "A outra metade do par acima: a coluna que recebe o que sai. Uma planilha usa Valor ou este par, nunca os dois.",
  flow: "Aceita entrada/saída, receita/despesa, crédito/débito, +/-.",
  segment: "O agrupamento do dashboard: mercado, moradia, lazer…",
  asset: "Só para investimentos: CDB, Tesouro, ações, FII…",
  installment: "Qual parcela é esta. Se a planilha já escreve 3/12 numa célula só, deixe o campo abaixo vazio.",
  installmentTotal: "Quantas parcelas no total, quando isso mora numa coluna separada.",
};

/** Which header in the sheet feeds each canonical field. */
export type ColumnMap = Partial<Record<Field, string>>;

export interface SheetMeta {
  name: string;
  headers: string[];
  rowCount: number;
}

export interface Rules {
  /** Segment/description terms that mark a row as an investment movement. */
  investmentTerms: string[];
  /** Terms that mark an investment row as a yield rather than a principal move. */
  yieldTerms: string[];
  /** Terms that mark an inflow as a redemption of principal. */
  withdrawTerms: string[];
  /** Payment-method terms that mean "credit card". */
  creditTerms: string[];
  /** Segments to hide from the expense breakdown (internal transfers, etc). */
  ignoredSegments: string[];
  /**
   * Segments whose entradas count as income on the painel and planejamento.
   * Any other entrada — estorno, reembolso, a friend paying their share — is
   * money coming back, so it lowers spending in its own segment instead.
   */
  incomeSegments: string[];
  /**
   * Description terms that mark an investment row as renda fixa (CDB, LCA, CCB,
   * Tesouro...). The metas screen counts what went into these, net of what came
   * back out, as the money actually put away.
   */
  fixedIncomeTerms: string[];
}

export interface PulseConfig {
  /** OneDrive share link, SharePoint link, or any direct URL to .xlsx/.csv. */
  sourceUrl: string;
  /** Empty means "first sheet". */
  sheetName: string;
  /** Header row index, 0-based, in case the sheet has a title above the table. */
  headerRow: number | null;
  columns: ColumnMap;
  rules: Rules;
  /** Money put away outside the ledger, typed in by hand on /metas. */
  savings: SavingsBox[];
  /** When the savings were last edited, since they go stale until updated. */
  savingsUpdatedAt: string | null;
  updatedAt: string | null;
}

/** A cofrinho: a balance kept aside for the saving goal that no sheet records. */
export interface SavingsBox {
  name: string;
  amount: number;
}

export interface ParseIssue {
  sheet: string;
  row: number;
  reason: string;
}

/**
 * One payment received for work, read from the earnings sheets (CLT, MEI, ME).
 * The amount is what actually landed: net of the CLT discounts, net of taxes for
 * the companies.
 */
export interface Earning {
  /** ISO date, yyyy-mm-dd. */
  date: string;
  amount: number;
  /** Label of the sheet it came from ("CLT", "MEI", "ME"). */
  source: string;
  sheet: string;
  row: number;
}

export interface Dataset {
  transactions: Transaction[];
  /** Payments read from the earnings sheets; empty for a CSV source. */
  earnings: Earning[];
  /** Earnings sheets that were expected but not found, or had no usable column. */
  earningsMissing: string[];
  sheets: SheetMeta[];
  usedSheet: string;
  /** The mapping actually applied — auto-detected unless the user pinned one. */
  columns: ColumnMap;
  autoMapped: boolean;
  issues: ParseIssue[];
  fetchedAt: string;
  sourceLabel: string;
}
