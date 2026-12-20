function luhnCheck(raw) {
    const digits = raw.replace(/\D/g, "");
    if (digits.length < 13 || digits.length > 19 || /^(\d)\1+$/.test(digits)) {
        return false;
    }
    let sum = 0;
    let shouldDouble = false;
    for (let i = digits.length - 1; i >= 0; i -= 1) {
        let digit = digits.charCodeAt(i) - 48;
        if (shouldDouble) {
            digit *= 2;
            if (digit > 9)
                digit -= 9;
        }
        sum += digit;
        shouldDouble = !shouldDouble;
    }
    return sum % 10 === 0;
}
const VERHOEFF_D = [
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
    [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
    [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
    [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
    [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
    [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
    [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
    [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
    [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];
const VERHOEFF_P = [
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
    [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
    [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
    [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
    [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
    [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
    [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];
function verhoeffCheck(raw) {
    const digits = raw.replace(/\D/g, "");
    if (digits.length !== 12 ||
        digits[0] === "0" ||
        digits[0] === "1" ||
        /^(\d)\1+$/.test(digits)) {
        return false;
    }
    let checksum = 0;
    for (let i = 0; i < digits.length; i += 1) {
        const digit = digits.charCodeAt(digits.length - 1 - i) - 48;
        checksum = VERHOEFF_D[checksum][VERHOEFF_P[i % 8][digit]];
    }
    return checksum === 0;
}
function shannonEntropy(value) {
    const counts = new Map();
    for (const ch of value) {
        counts.set(ch, (counts.get(ch) ?? 0) + 1);
    }
    let entropy = 0;
    for (const count of counts.values()) {
        const p = count / value.length;
        entropy -= p * Math.log2(p);
    }
    return entropy;
}
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PLACEHOLDER_VALUE = /^(?:your[_-]|changeme|placeholder|example|replace[_-]?me|dummy|sample|process\.env\.|import\.meta\.env\.|os\.getenv|config\.|req\.|res\.|ctx\.|localStorage\.|sessionStorage\.|\$\{|\{\{|%.*%$|<.+>$)/i;
const LITERAL_IGNORE = /^(?:true|false|null|undefined|none|localhost|required|optional|nullable|validation|disabled|enabled|provided|missing|invalid|expired|mismatch|incorrect|string|number|boolean|object|unknown|never|default|readonly|inherited|deprecated)$/i;
const CALL_EXPRESSION = /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*\([^)]*\)?$/;
function isLikelyLabeledSecret(value) {
    const trimmed = value.trim();
    if (trimmed.length < 8)
        return false;
    if (LITERAL_IGNORE.test(trimmed))
        return false;
    if (PLACEHOLDER_VALUE.test(trimmed))
        return false;
    if (CALL_EXPRESSION.test(trimmed))
        return false;
    if (/^[xX*•.]+$/.test(trimmed))
        return false;
    return true;
}
function isHexSecret(value) {
    if (value.length < 32 || value.length > 256)
        return false;
    if (!/^[0-9a-fA-F]+$/.test(value))
        return false;
    if (!/[a-fA-F]/.test(value) || !/\d/.test(value))
        return false;
    if (/^([0-9a-fA-F]{1,16})\1+$/.test(value))
        return false;
    return shannonEntropy(value.toLowerCase()) >= 3.3;
}
function isHighEntropyBareToken(value) {
    if (value.length < 24 || value.length > 256)
        return false;
    if (UUID_PATTERN.test(value))
        return false;
    if (PLACEHOLDER_VALUE.test(value))
        return false;
    const hasLower = /[a-z]/.test(value);
    const hasUpper = /[A-Z]/.test(value);
    const digitCount = (value.match(/\d/g) ?? []).length;
    // Require lower + upper + at least 2 digits to skip most V2/OAuth2 class names
    if (!hasLower || !hasUpper || digitCount < 2)
        return false;
    return shannonEntropy(value) >= 3.9;
}
function isLikelyReversedSecret(value) {
    const trimmed = value.trim();
    if (!isLikelyLabeledSecret(trimmed))
        return false;
    if (/^[A-Z][A-Z0-9]*_[A-Z0-9_]*$/.test(trimmed))
        return false;
    if (/^https?:\/\//i.test(trimmed))
        return false;
    if (isHexSecret(trimmed) || isHighEntropyBareToken(trimmed))
        return true;
    return trimmed.length >= 10 && /\d/.test(trimmed);
}
const SECRET_LABEL_GROUP = "(?:(?:API|AUTH|SERVICE|ENCRYPTION|SIGNING|MASTER|CRON|SESSION|WEBHOOK|JWT|CLIENT)[_-]?(?:KEY|SECRET)|APIKEY|SECRET|ACCESS[_-]?TOKEN|REFRESH[_-]?TOKEN|AUTH[_-]?TOKEN|BOT[_-]?TOKEN|PRIVATE[_-]?KEY|PASSWORD|PASSWD|PWD|TOKEN)";
export const DEFAULT_DETECTORS = [
    {
        category: "PRIVATE_KEY",
        priority: 100,
        pattern: /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----[\s\S]*?-----END (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/g,
    },
    {
        category: "DB_URL",
        priority: 98,
        pattern: /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|redis|rediss|amqps?):\/\/[^\s"'`<>@]+:[^\s"'`<>@]+@[^\s"'`<>;,)]+/gi,
    },
    {
        category: "JWT",
        priority: 97,
        // Bare JWTs (Supabase anon/service_role, Auth0, OAuth) — no label or Bearer required
        pattern: /(?<![A-Za-z0-9_-])ey[A-Za-z0-9_-]{8,}\.ey[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}(?![A-Za-z0-9_-])/g,
    },
    {
        category: "TELEGRAM",
        priority: 96,
        pattern: /(?<!\d)\d{8,10}:[A-Za-z0-9_-]{35}(?![A-Za-z0-9_-])/g,
    },
    {
        category: "KEY",
        priority: 95,
        // Bare vendor-prefixed keys & webhooks (zero label required)
        pattern: /(?<![A-Za-z0-9_-])(?:sk-(?:ant|proj|svcacct|admin|or-v1)-[A-Za-z0-9_-]{20,}|sk-[A-Za-z0-9]{20,}|(?:sk|rk|rzp)_(?:live|test)_[A-Za-z0-9]{14,}|whsec_[A-Za-z0-9]{24,}|AIza[A-Za-z0-9_-]{30,45}|AQ\.[A-Za-z0-9_-]{20,}|sb_secret_[A-Za-z0-9_-]{16,}|sbp_[A-Za-z0-9]{20,}|(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,45}|github_pat_[A-Za-z0-9_]{30,100}|glpat-[A-Za-z0-9_-]{20,}|gsk_[A-Za-z0-9]{20,}|hf_[A-Za-z0-9]{20,}|re_[A-Za-z0-9_]{20,}|pplx-[A-Za-z0-9]{20,}|r8_[A-Za-z0-9]{20,}|fw_[A-Za-z0-9]{20,}|lsv2_[A-Za-z0-9_-]{20,}|xai-[A-Za-z0-9]{20,}|(?:AKIA|ASIA)[0-9A-Z]{16}|xox[abposrc]-[A-Za-z0-9-]{20,}|xapp-1-[A-Za-z0-9-]{20,}|https:\/\/hooks\.slack\.com\/services\/T[A-Z0-9]+\/B[A-Z0-9]+\/[A-Za-z0-9]+|https:\/\/discord(?:app)?\.com\/api\/webhooks\/\d+\/[A-Za-z0-9_-]+)(?![A-Za-z0-9_-])/g,
    },
    {
        category: "KEY",
        priority: 90,
        // Opaque Authorization: Bearer <token> (JWT at 97 wins for JWTs)
        pattern: /(?<=Bearer\s+)[A-Za-z0-9._~+/=-]{16,}/gi,
        validate: isLikelyLabeledSecret,
    },
    {
        category: "SECRET",
        priority: 85,
        // Forward labeled secrets: "CRON_SECRET = <value>" using :, =, ;, or " - "
        pattern: new RegExp(`(?<=\\b[A-Z0-9_]{0,40}${SECRET_LABEL_GROUP}\\s*(?:[:=;]|\\s-\\s)\\s*["']?)[^\\s"';,\`]{8,}`, "gi"),
        validate: isLikelyLabeledSecret,
    },
    {
        category: "SECRET",
        priority: 84,
        // Reversed labeled secrets: "<value> = CRON_SECRET" using :, =, ;, or " - "
        pattern: new RegExp(`(?<![A-Za-z0-9_])[^\\s"';,\`=:()[\\]{}]{8,}(?=["']?(?:\\s*[:=;]\\s*|\\s+-\\s+)["']?[A-Z0-9_]{0,40}${SECRET_LABEL_GROUP}\\b)`, "gi"),
        validate: isLikelyReversedSecret,
    },
    {
        category: "KEY",
        priority: 83,
        // Bare hex secrets (e.g. openssl rand -hex 16/24/32), skipping labeled git/sha/md5 hashes
        pattern: /(?<![A-Za-z0-9_/\\.-])(?<!\b(?:commit|sha|sha-?1|sha-?256|sha-?512|md5|checksum|digest|etag|integrity|hash)[:=\s]{1,3})[0-9a-fA-F]{32,256}(?![A-Za-z0-9_.-])/g,
        validate: isHexSecret,
    },
    {
        category: "KEY",
        priority: 82,
        // Completely unlabeled random mixed-case API keys pasted bare
        pattern: /(?<![A-Za-z0-9_:/\\.-])[A-Za-z0-9_-]{24,256}(?![A-Za-z0-9_.-])/g,
        validate: isHighEntropyBareToken,
    },
    {
        category: "EMAIL",
        priority: 80,
        pattern: /\b(?!git@)[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    },
    {
        category: "CARD",
        priority: 75,
        pattern: /(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g,
        validate: luhnCheck,
    },
    {
        category: "AADHAAR",
        priority: 72,
        pattern: /(?<!\d)[2-9]\d{3}[ -]?\d{4}[ -]?\d{4}(?!\d)/g,
        validate: verhoeffCheck,
    },
    {
        category: "PAN",
        priority: 70,
        pattern: /\b[A-Z]{5}\d{4}[A-Z]\b/g,
    },
    {
        category: "PHONE",
        priority: 60,
        // Bare Indian mobiles (10-digit, 0-prefixed, 91/+91, 5-5 or 3-3-4 spacing) — no label required
        pattern: /(?<!\d)(?:\+?91[\s-]?|0)?[6-9](?:\d{4}[\s-]?\d{5}|\d{2}[\s-]?\d{3}[\s-]?\d{4})(?!\d)/g,
    },
];
