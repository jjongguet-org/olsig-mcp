/**
 * Zero-dependency, zero-network offline MCP stdio server exposing 5 deterministic
 * prediction-market calculators (`olsig-mcp --local`).
 *
 * Uses ONLY Node.js built-in `node:readline` — never imports network/fs/process
 * modules and never invokes `fetch`.
 */

import readline from "node:readline";

const MAX_LINE_BYTES = 64 * 1024;
const DEFAULT_PROTOCOL_VERSION = "2025-11-25";
const PROTOCOL_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_BRIER_PREDICTIONS = 10_000;
const MAX_VIG_OUTCOMES = 50;

function readOnlyAnnotations(title) {
  return {
    title,
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  };
}

function round(value, digits = 8) {
  if (!Number.isFinite(value)) return value;
  const factor = 10 ** digits;
  const scaled = value * factor;
  if (!Number.isFinite(scaled)) return value;
  const rounded = Math.round(scaled) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function assertAllowedKeys(obj, allowedKeys, fnName) {
  for (const key of Object.keys(obj)) {
    if (!allowedKeys.has(key)) {
      throw new TypeError(`${fnName} received unknown argument: ${key}.`);
    }
  }
}

const EV_KEYS = new Set(["model_prob", "market_price", "stake", "fee_rate", "side"]);
const KELLY_KEYS = new Set(["model_prob", "market_price", "bankroll", "fraction", "max_fraction", "fee_rate", "side"]);
const BRIER_KEYS = new Set(["predictions", "num_buckets"]);
const BRIER_ITEM_KEYS = new Set(["prob", "outcome"]);
const VIG_KEYS = new Set(["prices", "labels", "method"]);
const BAYES_KEYS = new Set(["prior", "likelihood_ratio", "likelihood_true", "likelihood_false"]);
const ZERO_EDGE_EPS = 1e-12;

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function assertFiniteNumber(value, name) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new TypeError(`${name} must be a finite number.`);
  }
  return value;
}

function assertRange(value, name, { min = -Infinity, max = Infinity, minExclusive = false, maxExclusive = false } = {}) {
  const num = assertFiniteNumber(value, name);
  const lowOk = minExclusive ? num > min : num >= min;
  const highOk = maxExclusive ? num < max : num <= max;
  if (!lowOk || !highOk) {
    const lowBr = minExclusive ? "(" : "[";
    const highBr = maxExclusive ? ")" : "]";
    throw new RangeError(`${name} must be in ${lowBr}${min}, ${max}${highBr}.`);
  }
  return num;
}

function assertSide(side) {
  if (side === undefined) return "yes";
  if (side !== "yes" && side !== "no") {
    throw new RangeError('side must be "yes" or "no".');
  }
  return side;
}

function assertObjectArgs(args, fnName) {
  if (!isPlainObject(args)) {
    throw new TypeError(`${fnName} arguments must be a JSON object.`);
  }
}

/**
 * Expected value & edge calculator for a binary prediction-market contract.
 */
export function evCalculator(args) {
  assertObjectArgs(args, "ev_calculator");
  assertAllowedKeys(args, EV_KEYS, "ev_calculator");
  const modelProb = assertRange(args.model_prob, "model_prob", { min: 0, max: 1 });
  const marketPrice = assertRange(args.market_price, "market_price", { min: 0, max: 1, minExclusive: true, maxExclusive: true });
  const stake = args.stake === undefined ? 1 : assertRange(args.stake, "stake", { min: 0, minExclusive: true });
  const feeRate = args.fee_rate === undefined ? 0 : assertRange(args.fee_rate, "fee_rate", { min: 0, max: 1, maxExclusive: true });
  const side = assertSide(args.side);

  const p = side === "no" ? 1 - modelProb : modelProb;
  const price = side === "no" ? 1 - marketPrice : marketPrice;
  const shares = stake / price;
  const grossWinProfit = shares * (1 - price);
  const netWinProfit = grossWinProfit * (1 - feeRate);
  const expectedValue = p * netWinProfit - (1 - p) * stake;
  const netOdds = netWinProfit / stake;
  const evPerDollar = p * netOdds - (1 - p);
  const edge = p - price;
  const edgePp = edge * 100;
  const breakevenProb = 1 / (1 + netOdds);
  if (
    !Number.isFinite(shares) ||
    !Number.isFinite(grossWinProfit) ||
    !Number.isFinite(netWinProfit) ||
    !Number.isFinite(expectedValue) ||
    !Number.isFinite(evPerDollar) ||
    !Number.isFinite(netOdds) ||
    !Number.isFinite(breakevenProb)
  ) {
    throw new RangeError("Computed EV values overflow finite IEEE-754 range; reduce stake.");
  }
  const isPositiveEv = evPerDollar > ZERO_EDGE_EPS;

  return {
    side,
    model_prob: round(p),
    market_price: round(price),
    stake: round(stake),
    fee_rate: round(feeRate),
    shares: round(shares),
    gross_win_profit: round(grossWinProfit),
    net_win_profit: round(netWinProfit),
    expected_value: round(expectedValue),
    ev_per_dollar: round(evPerDollar),
    edge: round(edge),
    edge_pp: round(edgePp, 4),
    net_odds: round(netOdds),
    breakeven_prob: round(breakevenProb),
    is_positive_ev: isPositiveEv,
  };
}

/**
 * Full/fractional Kelly criterion position sizer with maximum bankroll cap.
 */
export function kellySizer(args) {
  assertObjectArgs(args, "kelly_sizer");
  assertAllowedKeys(args, KELLY_KEYS, "kelly_sizer");
  const modelProb = assertRange(args.model_prob, "model_prob", { min: 0, max: 1 });
  const marketPrice = assertRange(args.market_price, "market_price", { min: 0, max: 1, minExclusive: true, maxExclusive: true });
  const bankroll = args.bankroll === undefined ? 1000 : assertRange(args.bankroll, "bankroll", { min: 0, minExclusive: true });
  const fraction = args.fraction === undefined ? 0.5 : assertRange(args.fraction, "fraction", { min: 0, max: 1, minExclusive: true });
  const maxFraction = args.max_fraction === undefined ? 0.25 : assertRange(args.max_fraction, "max_fraction", { min: 0, max: 1, minExclusive: true });
  const feeRate = args.fee_rate === undefined ? 0 : assertRange(args.fee_rate, "fee_rate", { min: 0, max: 1, maxExclusive: true });
  const side = assertSide(args.side);

  const p = side === "no" ? 1 - modelProb : modelProb;
  const q = 1 - p;
  const price = side === "no" ? 1 - marketPrice : marketPrice;
  const b = ((1 - price) / price) * (1 - feeRate);
  const rawKellyFraction = (b * p - q) / b;
  const fullKellyFraction = rawKellyFraction > ZERO_EDGE_EPS ? rawKellyFraction : 0;
  const fractionalKelly = fullKellyFraction * fraction;
  const cappedFraction = Math.min(fractionalKelly, maxFraction);
  const wasCapped = fractionalKelly > maxFraction;
  const recommendedStake = bankroll * cappedFraction;
  const expectedValue = recommendedStake * (p * b - q);
  if (
    !Number.isFinite(b) ||
    !Number.isFinite(rawKellyFraction) ||
    !Number.isFinite(recommendedStake) ||
    !Number.isFinite(expectedValue)
  ) {
    throw new RangeError("Computed Kelly values overflow finite IEEE-754 range; reduce bankroll.");
  }
  const edgePp = (p - price) * 100;
  const action = cappedFraction > 0 && recommendedStake > 0 ? "size_position" : "no_bet";

  return {
    side,
    model_prob: round(p),
    market_price: round(price),
    bankroll: round(bankroll),
    fraction: round(fraction),
    max_fraction: round(maxFraction),
    fee_rate: round(feeRate),
    net_odds: round(b),
    raw_kelly_fraction: round(rawKellyFraction),
    full_kelly_fraction: round(fullKellyFraction),
    fractional_kelly_fraction: round(fractionalKelly),
    capped_fraction: round(cappedFraction),
    was_capped: wasCapped,
    recommended_stake: round(recommendedStake),
    expected_value: round(expectedValue),
    edge_pp: round(edgePp, 4),
    action,
  };
}

/**
 * Brier score and equal-width calibration bucket diagnostics.
 */
export function brierScore(args) {
  assertObjectArgs(args, "brier_score");
  assertAllowedKeys(args, BRIER_KEYS, "brier_score");
  const predictions = args.predictions;
  if (!Array.isArray(predictions) || predictions.length === 0) {
    throw new RangeError("predictions must be a non-empty array.");
  }
  if (predictions.length > MAX_BRIER_PREDICTIONS) {
    throw new RangeError(`predictions must contain at most ${MAX_BRIER_PREDICTIONS} entries.`);
  }
  let numBuckets = 5;
  if (args.num_buckets !== undefined) {
    if (typeof args.num_buckets !== "number" || !Number.isInteger(args.num_buckets) || args.num_buckets < 2 || args.num_buckets > 20) {
      throw new RangeError("num_buckets must be an integer in [2, 20].");
    }
    numBuckets = args.num_buckets;
  }

  const bucketAccum = Array.from({ length: numBuckets }, () => ({
    count: 0,
    sumProb: 0,
    sumOutcome: 0,
    sumSqErr: 0,
  }));

  let sumSqErr = 0;
  let sumProb = 0;
  let sumOutcome = 0;

  for (let i = 0; i < predictions.length; i += 1) {
    const item = predictions[i];
    if (!isPlainObject(item)) {
      throw new TypeError(`predictions[${i}] must be an object with prob and outcome.`);
    }
    assertAllowedKeys(item, BRIER_ITEM_KEYS, `predictions[${i}]`);
    const prob = assertRange(item.prob, `predictions[${i}].prob`, { min: 0, max: 1 });
    if (typeof item.outcome !== "number" || (item.outcome !== 0 && item.outcome !== 1)) {
      throw new RangeError(`predictions[${i}].outcome must be integer 0 or 1.`);
    }
    const outcome = item.outcome;
    const sqErr = (prob - outcome) ** 2;
    sumSqErr += sqErr;
    sumProb += prob;
    sumOutcome += outcome;

    const idx = Math.min(Math.floor(prob * numBuckets), numBuckets - 1);
    const acc = bucketAccum[idx];
    acc.count += 1;
    acc.sumProb += prob;
    acc.sumOutcome += outcome;
    acc.sumSqErr += sqErr;
  }

  const n = predictions.length;
  const score = sumSqErr / n;
  const baseRate = sumOutcome / n;
  const meanPredictedProb = sumProb / n;
  const calibrationGap = meanPredictedProb - baseRate;
  const climatologyBrier = baseRate * (1 - baseRate);
  const brierSkillVsCoin = 1 - score / 0.25;
  const brierSkillVsClimatology = climatologyBrier > 0 ? 1 - score / climatologyBrier : 0;

  const buckets = [];
  let ece = 0;
  for (let i = 0; i < numBuckets; i += 1) {
    const acc = bucketAccum[i];
    if (acc.count === 0) continue;
    const minProb = i / numBuckets;
    const maxProb = (i + 1) / numBuckets;
    const meanProb = acc.sumProb / acc.count;
    const empiricalRate = acc.sumOutcome / acc.count;
    const calErr = meanProb - empiricalRate;
    ece += (acc.count / n) * Math.abs(calErr);
    buckets.push({
      bucket_label: `${Math.round(minProb * 100)}-${Math.round(maxProb * 100)}%`,
      min_prob: round(minProb, 4),
      max_prob: round(maxProb, 4),
      count: acc.count,
      mean_prob: round(meanProb),
      empirical_rate: round(empiricalRate),
      calibration_error: round(calErr),
      brier_score: round(acc.sumSqErr / acc.count),
    });
  }

  return {
    count: n,
    num_buckets: numBuckets,
    brier_score: round(score),
    base_rate: round(baseRate),
    mean_predicted_prob: round(meanPredictedProb),
    calibration_gap: round(calibrationGap),
    climatology_brier: round(climatologyBrier),
    brier_skill_vs_coin: round(brierSkillVsCoin),
    brier_skill_vs_climatology: round(brierSkillVsClimatology),
    ece: round(ece),
    buckets,
  };
}

/**
 * Implied probability de-vigging / normalization (proportional or power method).
 */
export function vigRemover(args) {
  assertObjectArgs(args, "vig_remover");
  assertAllowedKeys(args, VIG_KEYS, "vig_remover");
  const prices = args.prices;
  if (!Array.isArray(prices) || prices.length < 2 || prices.length > MAX_VIG_OUTCOMES) {
    throw new RangeError(`prices must be an array of 2 to ${MAX_VIG_OUTCOMES} probabilities.`);
  }
  const validatedPrices = prices.map((val, i) =>
    assertRange(val, `prices[${i}]`, { min: 0, max: 1, minExclusive: true, maxExclusive: true }),
  );

  let labels;
  if (args.labels !== undefined) {
    if (!Array.isArray(args.labels) || args.labels.length !== validatedPrices.length) {
      throw new RangeError("labels must be an array matching prices.length.");
    }
    labels = args.labels.map((label, i) => {
      if (typeof label !== "string" || !label.trim()) {
        throw new TypeError(`labels[${i}] must be a non-empty string.`);
      }
      return label.trim();
    });
  } else {
    labels = validatedPrices.map((_, i) => `outcome_${i + 1}`);
  }

  const method = args.method === undefined ? "proportional" : args.method;
  if (method !== "proportional" && method !== "power") {
    throw new RangeError('method must be "proportional" or "power".');
  }

  const rawSum = validatedPrices.reduce((acc, p) => acc + p, 0);
  const overround = rawSum - 1;
  const overroundPct = overround * 100;
  const vigPct = ((rawSum - 1) / rawSum) * 100;

  let fairProbs;
  let powerExponent = null;
  if (method === "proportional") {
    fairProbs = validatedPrices.map((p) => p / rawSum);
  } else {
    const sumPow = (k) => validatedPrices.reduce((acc, p) => acc + p ** k, 0);
    let lo = 0;
    let hi = 1;
    // Since each p_i is in (0, 1), sum(p_i^k) strictly decreases with k.
    if (Math.abs(rawSum - 1) <= 1e-15) {
      powerExponent = 1;
      fairProbs = validatedPrices.slice();
    } else if (rawSum > 1) {
      while (sumPow(hi) > 1 && Number.isFinite(hi) && hi < 1e9) {
        hi *= 2;
      }
      if (!Number.isFinite(hi) || sumPow(hi) > 1) {
        throw new RangeError("Power de-vigging did not converge for extreme overround; use method 'proportional'.");
      }
      lo = hi === 1 ? 0 : hi / 2;
      for (let iter = 0; iter < 120; iter += 1) {
        const mid = (lo + hi) / 2;
        if (sumPow(mid) > 1) lo = mid;
        else hi = mid;
      }
      powerExponent = (lo + hi) / 2;
      fairProbs = validatedPrices.map((p) => p ** powerExponent);
    } else {
      hi = 1;
      lo = 0;
      for (let iter = 0; iter < 120; iter += 1) {
        const mid = (lo + hi) / 2;
        if (sumPow(mid) > 1) lo = mid;
        else hi = mid;
      }
      powerExponent = (lo + hi) / 2;
      fairProbs = validatedPrices.map((p) => p ** powerExponent);
    }
  }

  for (let i = 0; i < fairProbs.length; i += 1) {
    if (!Number.isFinite(fairProbs[i]) || fairProbs[i] <= 0 || !Number.isFinite(1 / fairProbs[i])) {
      throw new RangeError("Power de-vigging underflowed a tail probability to zero; use method 'proportional'.");
    }
  }

  const fairSum = fairProbs.reduce((acc, p) => acc + p, 0);
  const outcomes = validatedPrices.map((rawProb, i) => ({
    label: labels[i],
    raw_prob: round(rawProb),
    fair_prob: round(fairProbs[i]),
    vig_removed_pp: round((rawProb - fairProbs[i]) * 100, 4),
    decimal_odds: round(1 / fairProbs[i], 6),
  }));

  const result = {
    method,
    raw_sum: round(rawSum),
    overround: round(overround),
    overround_pct: round(overroundPct, 4),
    vig_pct: round(vigPct, 4),
    fair_sum: round(fairSum),
    outcomes,
  };
  if (powerExponent !== null) {
    result.power_exponent = round(powerExponent);
  }
  return result;
}

/**
 * Bayesian posterior probability update from prior and either likelihood_ratio
 * or (likelihood_true, likelihood_false). Enforces Cromwell's rule (positive LR).
 */
export function bayesUpdater(args) {
  assertObjectArgs(args, "bayes_updater");
  assertAllowedKeys(args, BAYES_KEYS, "bayes_updater");
  const prior = assertRange(args.prior, "prior", { min: 0, max: 1, minExclusive: true, maxExclusive: true });
  const hasLr = args.likelihood_ratio !== undefined;
  const hasLt = args.likelihood_true !== undefined;
  const hasLf = args.likelihood_false !== undefined;

  if (hasLr && (hasLt || hasLf)) {
    throw new RangeError("Provide either likelihood_ratio or both likelihood_true and likelihood_false, not both.");
  }
  if (!hasLr && !(hasLt && hasLf)) {
    throw new RangeError("Provide either likelihood_ratio (> 0) or both likelihood_true and likelihood_false (both in (0, 1]).");
  }

  let lr;
  let mode;
  if (hasLr) {
    lr = assertRange(args.likelihood_ratio, "likelihood_ratio", { min: 0, minExclusive: true });
    mode = "likelihood_ratio";
  } else {
    const lt = assertRange(args.likelihood_true, "likelihood_true", { min: 0, max: 1, minExclusive: true });
    const lf = assertRange(args.likelihood_false, "likelihood_false", { min: 0, max: 1, minExclusive: true });
    lr = lt / lf;
    mode = "likelihood_pair";
  }

  if (!Number.isFinite(lr) || lr <= 0) {
    throw new RangeError("Derived likelihood ratio must be a finite positive number.");
  }

  const priorOdds = prior / (1 - prior);
  const posteriorOdds = priorOdds * lr;
  const posterior = (prior * lr) / (prior * lr + (1 - prior));
  if (!Number.isFinite(priorOdds) || !Number.isFinite(posteriorOdds) || !Number.isFinite(posterior)) {
    throw new RangeError("Computed posterior odds overflow finite IEEE-754 range.");
  }
  const shiftPp = (posterior - prior) * 100;
  const logBayesFactor = Math.log(lr);

  return {
    mode,
    prior: round(prior),
    likelihood_ratio: round(lr),
    prior_odds: round(priorOdds),
    posterior_odds: round(posteriorOdds),
    posterior: round(posterior),
    shift_pp: round(shiftPp, 4),
    log_bayes_factor: round(logBayesFactor),
  };
}

export const LOCAL_TOOLS = [
  {
    name: "ev_calculator",
    description:
      "Compute expected value (EV), edge (percentage points), net payout odds, and breakeven probability for a binary YES/NO prediction market contract. Deterministic, zero-network offline calculator.",
    inputSchema: {
      type: "object",
      properties: {
        model_prob: {
          type: "number",
          minimum: 0,
          maximum: 1,
          description: "Your estimated true probability of YES (0 to 1).",
        },
        market_price: {
          type: "number",
          exclusiveMinimum: 0,
          exclusiveMaximum: 1,
          description: "Current YES market price / implied probability (strictly between 0 and 1).",
        },
        stake: {
          type: "number",
          exclusiveMinimum: 0,
          default: 1,
          description: "Dollar stake risked (must be > 0, default 1).",
        },
        fee_rate: {
          type: "number",
          minimum: 0,
          exclusiveMaximum: 1,
          default: 0,
          description: "Fee fraction charged on gross winning profit (0 <= fee_rate < 1, default 0).",
        },
        side: {
          type: "string",
          enum: ["yes", "no"],
          default: "yes",
          description: "Contract side evaluated ('yes' or 'no', default 'yes').",
        },
      },
      required: ["model_prob", "market_price"],
      additionalProperties: false,
    },
    outputSchema: {
      type: "object",
      properties: {
        side: { type: "string" },
        model_prob: { type: "number" },
        market_price: { type: "number" },
        stake: { type: "number" },
        fee_rate: { type: "number" },
        shares: { type: "number" },
        gross_win_profit: { type: "number" },
        net_win_profit: { type: "number" },
        expected_value: { type: "number" },
        ev_per_dollar: { type: "number" },
        edge: { type: "number" },
        edge_pp: { type: "number" },
        net_odds: { type: "number" },
        breakeven_prob: { type: "number" },
        is_positive_ev: { type: "boolean" },
      },
      required: [
        "side",
        "model_prob",
        "market_price",
        "stake",
        "fee_rate",
        "shares",
        "gross_win_profit",
        "net_win_profit",
        "expected_value",
        "ev_per_dollar",
        "edge",
        "edge_pp",
        "net_odds",
        "breakeven_prob",
        "is_positive_ev",
      ],
      additionalProperties: false,
    },
    annotations: readOnlyAnnotations("Expected Value Calculator"),
  },
  {
    name: "kelly_sizer",
    description:
      "Calculate full and fractional Kelly criterion position sizing with an explicit maximum bankroll fraction cap for binary prediction market contracts. Deterministic, zero-network offline calculator.",
    inputSchema: {
      type: "object",
      properties: {
        model_prob: {
          type: "number",
          minimum: 0,
          maximum: 1,
          description: "Your estimated true probability of YES (0 to 1).",
        },
        market_price: {
          type: "number",
          exclusiveMinimum: 0,
          exclusiveMaximum: 1,
          description: "Current YES market price / implied probability (strictly between 0 and 1).",
        },
        bankroll: {
          type: "number",
          exclusiveMinimum: 0,
          default: 1000,
          description: "Total bankroll amount (> 0, default 1000).",
        },
        fraction: {
          type: "number",
          exclusiveMinimum: 0,
          maximum: 1,
          default: 0.5,
          description: "Kelly multiplier (e.g. 0.5 for half-Kelly, 1.0 for full Kelly; default 0.5).",
        },
        max_fraction: {
          type: "number",
          exclusiveMinimum: 0,
          maximum: 1,
          default: 0.25,
          description: "Hard cap on bankroll fraction staked (default 0.25).",
        },
        fee_rate: {
          type: "number",
          minimum: 0,
          exclusiveMaximum: 1,
          default: 0,
          description: "Fee fraction charged on gross winning profit (0 <= fee_rate < 1, default 0).",
        },
        side: {
          type: "string",
          enum: ["yes", "no"],
          default: "yes",
          description: "Contract side evaluated ('yes' or 'no', default 'yes').",
        },
      },
      required: ["model_prob", "market_price"],
      additionalProperties: false,
    },
    outputSchema: {
      type: "object",
      properties: {
        side: { type: "string" },
        model_prob: { type: "number" },
        market_price: { type: "number" },
        bankroll: { type: "number" },
        fraction: { type: "number" },
        max_fraction: { type: "number" },
        fee_rate: { type: "number" },
        net_odds: { type: "number" },
        raw_kelly_fraction: { type: "number" },
        full_kelly_fraction: { type: "number" },
        fractional_kelly_fraction: { type: "number" },
        capped_fraction: { type: "number" },
        was_capped: { type: "boolean" },
        recommended_stake: { type: "number" },
        expected_value: { type: "number" },
        edge_pp: { type: "number" },
        action: { type: "string" },
      },
      required: [
        "side",
        "model_prob",
        "market_price",
        "bankroll",
        "fraction",
        "max_fraction",
        "fee_rate",
        "net_odds",
        "raw_kelly_fraction",
        "full_kelly_fraction",
        "fractional_kelly_fraction",
        "capped_fraction",
        "was_capped",
        "recommended_stake",
        "expected_value",
        "edge_pp",
        "action",
      ],
      additionalProperties: false,
    },
    annotations: readOnlyAnnotations("Kelly Criterion Sizer"),
  },
  {
    name: "brier_score",
    description:
      "Compute Brier score, Brier skill scores (vs 0.25 coin flip and climatology), ECE, and equal-width calibration bucket diagnostics from resolved binary forecasts. Deterministic, zero-network offline calculator.",
    inputSchema: {
      type: "object",
      properties: {
        predictions: {
          type: "array",
          minItems: 1,
          maxItems: MAX_BRIER_PREDICTIONS,
          description: "Resolved forecasts (1 to 10,000 items).",
          items: {
            type: "object",
            properties: {
              prob: {
                type: "number",
                minimum: 0,
                maximum: 1,
                description: "Forecast probability in [0, 1].",
              },
              outcome: {
                type: "integer",
                enum: [0, 1],
                description: "Realized binary outcome (0 or 1).",
              },
            },
            required: ["prob", "outcome"],
            additionalProperties: false,
          },
        },
        num_buckets: {
          type: "integer",
          minimum: 2,
          maximum: 20,
          default: 5,
          description: "Number of equal-width calibration buckets (2 to 20, default 5).",
        },
      },
      required: ["predictions"],
      additionalProperties: false,
    },
    outputSchema: {
      type: "object",
      properties: {
        count: { type: "integer" },
        num_buckets: { type: "integer" },
        brier_score: { type: "number" },
        base_rate: { type: "number" },
        mean_predicted_prob: { type: "number" },
        calibration_gap: { type: "number" },
        climatology_brier: { type: "number" },
        brier_skill_vs_coin: { type: "number" },
        brier_skill_vs_climatology: { type: "number" },
        ece: { type: "number" },
        buckets: {
          type: "array",
          items: {
            type: "object",
            properties: {
              bucket_label: { type: "string" },
              min_prob: { type: "number" },
              max_prob: { type: "number" },
              count: { type: "integer" },
              mean_prob: { type: "number" },
              empirical_rate: { type: "number" },
              calibration_error: { type: "number" },
              brier_score: { type: "number" },
            },
            required: [
              "bucket_label",
              "min_prob",
              "max_prob",
              "count",
              "mean_prob",
              "empirical_rate",
              "calibration_error",
              "brier_score",
            ],
            additionalProperties: false,
          },
        },
      },
      required: [
        "count",
        "num_buckets",
        "brier_score",
        "base_rate",
        "mean_predicted_prob",
        "calibration_gap",
        "climatology_brier",
        "brier_skill_vs_coin",
        "brier_skill_vs_climatology",
        "ece",
        "buckets",
      ],
      additionalProperties: false,
    },
    annotations: readOnlyAnnotations("Brier Score & Calibration Diagnostics"),
  },
  {
    name: "vig_remover",
    description:
      "Remove bookmaker/venue overround (vig) from implied probabilities using proportional normalization or the power method to recover fair probabilities and decimal odds. Deterministic, zero-network offline calculator.",
    inputSchema: {
      type: "object",
      properties: {
        prices: {
          type: "array",
          minItems: 2,
          maxItems: MAX_VIG_OUTCOMES,
          items: { type: "number", exclusiveMinimum: 0, exclusiveMaximum: 1 },
          description: "Implied probabilities for mutually exclusive outcomes (2 to 50 values, each in (0, 1)).",
        },
        labels: {
          type: "array",
          items: { type: "string" },
          description: "Optional non-empty labels matching prices length.",
        },
        method: {
          type: "string",
          enum: ["proportional", "power"],
          default: "proportional",
          description: "De-vigging method: 'proportional' (multiplicative normalization) or 'power' (solve sum(p^k)=1).",
        },
      },
      required: ["prices"],
      additionalProperties: false,
    },
    outputSchema: {
      type: "object",
      properties: {
        method: { type: "string" },
        raw_sum: { type: "number" },
        overround: { type: "number" },
        overround_pct: { type: "number" },
        vig_pct: { type: "number" },
        fair_sum: { type: "number" },
        power_exponent: { type: "number" },
        outcomes: {
          type: "array",
          items: {
            type: "object",
            properties: {
              label: { type: "string" },
              raw_prob: { type: "number" },
              fair_prob: { type: "number" },
              vig_removed_pp: { type: "number" },
              decimal_odds: { type: "number" },
            },
            required: ["label", "raw_prob", "fair_prob", "vig_removed_pp", "decimal_odds"],
            additionalProperties: false,
          },
        },
      },
      required: ["method", "raw_sum", "overround", "overround_pct", "vig_pct", "fair_sum", "outcomes"],
      additionalProperties: false,
    },
    annotations: readOnlyAnnotations("Implied Probability De-Vigging Calculator"),
  },
  {
    name: "bayes_updater",
    description:
      "Update a prior probability to a posterior probability using either a positive likelihood_ratio (> 0) or a positive (likelihood_true, likelihood_false) pair (Cromwell's rule enforced so log_bayes_factor stays finite). Deterministic, zero-network offline calculator.",
    inputSchema: {
      type: "object",
      properties: {
        prior: {
          type: "number",
          exclusiveMinimum: 0,
          exclusiveMaximum: 1,
          description: "Prior probability strictly between 0 and 1.",
        },
        likelihood_ratio: {
          type: "number",
          exclusiveMinimum: 0,
          description: "Bayes factor P(E|H) / P(E|~H) (> 0). Omit if passing likelihood_true and likelihood_false.",
        },
        likelihood_true: {
          type: "number",
          exclusiveMinimum: 0,
          maximum: 1,
          description: "P(E|H) in (0, 1]. Must be paired with likelihood_false and mutually exclusive with likelihood_ratio.",
        },
        likelihood_false: {
          type: "number",
          exclusiveMinimum: 0,
          maximum: 1,
          description: "P(E|~H) in (0, 1]. Must be paired with likelihood_true and mutually exclusive with likelihood_ratio.",
        },
      },
      required: ["prior"],
      additionalProperties: false,
    },
    outputSchema: {
      type: "object",
      properties: {
        mode: { type: "string" },
        prior: { type: "number" },
        likelihood_ratio: { type: "number" },
        prior_odds: { type: "number" },
        posterior_odds: { type: "number" },
        posterior: { type: "number" },
        shift_pp: { type: "number" },
        log_bayes_factor: { type: "number" },
      },
      required: [
        "mode",
        "prior",
        "likelihood_ratio",
        "prior_odds",
        "posterior_odds",
        "posterior",
        "shift_pp",
        "log_bayes_factor",
      ],
      additionalProperties: false,
    },
    annotations: readOnlyAnnotations("Bayesian Posterior Probability Updater"),
  },
];

const TOOL_HANDLERS = new Map([
  ["ev_calculator", { fn: evCalculator, summarize: (r) => `EV (${r.side.toUpperCase()}): ${r.expected_value} (${r.edge_pp}pp edge, positive=${r.is_positive_ev})` }],
  ["kelly_sizer", { fn: kellySizer, summarize: (r) => `Kelly (${r.side.toUpperCase()}): action=${r.action}, stake=${r.recommended_stake} (${(r.capped_fraction * 100).toFixed(2)}% of bankroll)` }],
  ["brier_score", { fn: brierScore, summarize: (r) => `Brier score: ${r.brier_score} across ${r.count} forecasts (skill vs coin=${r.brier_skill_vs_coin}, ECE=${r.ece})` }],
  ["vig_remover", { fn: vigRemover, summarize: (r) => `De-vig (${r.method}): raw sum=${r.raw_sum}, vig=${r.vig_pct}%, fair sum=${r.fair_sum}` }],
  ["bayes_updater", { fn: bayesUpdater, summarize: (r) => `Bayes update: ${r.prior} -> ${r.posterior} (${r.shift_pp >= 0 ? "+" : ""}${r.shift_pp}pp, LR=${r.likelihood_ratio})` }],
]);

export function callLocalTool(name, args = {}) {
  const entry = TOOL_HANDLERS.get(name);
  if (!entry) {
    const err = new Error(`Unknown local calculator tool: ${name}`);
    err.code = -32602;
    throw err;
  }
  const result = entry.fn(args);
  return {
    content: [
      {
        type: "text",
        text: `${entry.summarize(result)}\n\n${JSON.stringify(result, null, 2)}`,
      },
    ],
    structuredContent: result,
    isError: false,
  };
}

function formatJsonRpcError(id, code, message) {
  return {
    jsonrpc: "2.0",
    id: id === undefined ? null : id,
    error: { code, message },
  };
}

function formatJsonRpcResult(id, result) {
  return {
    jsonrpc: "2.0",
    id,
    result,
  };
}

function isNotification(message) {
  return (
    isPlainObject(message) &&
    (!Object.prototype.hasOwnProperty.call(message, "id") || message.id === undefined)
  );
}

/**
 * Pure JSON-RPC 2.0 request handler for the offline --local MCP server.
 * Returns null for notifications so stdout stays completely silent.
 */
export function handleLocalRpcRequest(message, { version = "1.4.0" } = {}) {
  if (!isPlainObject(message)) {
    return formatJsonRpcError(null, -32600, "Invalid Request: expected JSON object.");
  }
  if (isNotification(message)) {
    return null;
  }

  const { id, method, params } = message;
  if (message.jsonrpc !== "2.0") {
    return formatJsonRpcError(id, -32600, 'Invalid Request: jsonrpc must be "2.0".');
  }
  if (typeof method !== "string" || !method) {
    return formatJsonRpcError(id, -32600, "Invalid Request: method must be a non-empty string.");
  }

  switch (method) {
    case "initialize": {
      const requested = isPlainObject(params) ? params.protocolVersion : undefined;
      const protocolVersion =
        typeof requested === "string" && PROTOCOL_DATE_RE.test(requested)
          ? requested
          : DEFAULT_PROTOCOL_VERSION;
      return formatJsonRpcResult(id, {
        protocolVersion,
        capabilities: {
          tools: { listChanged: false },
        },
        serverInfo: {
          name: "olsig-mcp-local",
          title: "Olsig Local Calculators MCP",
          version,
        },
        instructions:
          "Offline zero-network MCP mode providing 5 deterministic prediction-market calculators (ev_calculator, kelly_sizer, brier_score, vig_remover, bayes_updater). Run without --local to connect to hosted live data at https://olsig.io/mcp.",
      });
    }
    case "ping":
      return formatJsonRpcResult(id, {});
    case "tools/list":
      return formatJsonRpcResult(id, { tools: LOCAL_TOOLS });
    case "resources/list":
      return formatJsonRpcResult(id, { resources: [] });
    case "prompts/list":
      return formatJsonRpcResult(id, { prompts: [] });
    case "tools/call": {
      if (!isPlainObject(params) || typeof params.name !== "string" || !params.name) {
        return formatJsonRpcError(id, -32602, "Invalid params: tools/call requires a non-empty tool name.");
      }
      if (!TOOL_HANDLERS.has(params.name)) {
        return formatJsonRpcError(id, -32602, `Unknown tool: ${params.name}`);
      }
      const toolArgs = params.arguments === undefined ? {} : params.arguments;
      if (!isPlainObject(toolArgs)) {
        return formatJsonRpcError(id, -32602, "Invalid params: arguments must be a JSON object.");
      }
      try {
        return formatJsonRpcResult(id, callLocalTool(params.name, toolArgs));
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return formatJsonRpcResult(id, {
          content: [{ type: "text", text: `Validation error: ${msg}` }],
          isError: true,
        });
      }
    }
    default:
      return formatJsonRpcError(id, -32601, `Method not found: ${method}`);
  }
}

function writeLine(output, payload) {
  output.write(`${JSON.stringify(payload)}\n`);
}

function logErr(errOutput, message) {
  if (errOutput && typeof errOutput.write === "function") {
    errOutput.write(`[olsig-mcp] ${message}\n`);
  }
}

/**
 * Create a zero-network stdio MCP server serving the 5 deterministic calculators.
 */
export function createLocalStdioServer({
  input = process.stdin,
  output = process.stdout,
  errOutput = process.stderr,
  version = "1.4.0",
} = {}) {
  let stopped = false;

  function handleLine(line) {
    if (stopped) return;
    if (!line || !line.trim()) return;

    if (Buffer.byteLength(line, "utf8") > MAX_LINE_BYTES) {
      writeLine(output, formatJsonRpcError(null, -32600, "Request exceeds 64 KiB limit."));
      return;
    }

    let message;
    try {
      message = JSON.parse(line);
    } catch {
      writeLine(output, formatJsonRpcError(null, -32700, "Parse error: invalid JSON."));
      return;
    }

    const response = handleLocalRpcRequest(message, { version });
    if (response !== null) {
      writeLine(output, response);
    }
  }

  function start() {
    return new Promise((resolve) => {
      const rl = readline.createInterface({
        input,
        crlfDelay: Infinity,
      });

      rl.on("line", (line) => {
        try {
          handleLine(line);
        } catch (err) {
          logErr(errOutput, `Unhandled local server error: ${err instanceof Error ? err.message : String(err)}`);
        }
      });

      rl.once("close", () => resolve());

      input.once?.("error", (err) => {
        logErr(errOutput, `Input stream error: ${err instanceof Error ? err.message : String(err)}`);
      });
    });
  }

  function stop() {
    stopped = true;
  }

  return {
    mode: "local",
    start,
    stop,
  };
}
