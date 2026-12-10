// Dashboard-only lift. Relative sizes continue to inherit their enlarged base.
export const heavierWeight = value => {
  const number = value === 'normal' ? 400 : value === 'bold' ? 700 : Number(value);
  return Number.isFinite(number) && number > 0 ? Math.min(900, number + 50) : value;
};

export function dashboardTypography(css) {
  return css
    .replace(/(\bfont-size\s*:\s*)([^;}\n]+)/g, (_, prefix, value) =>
      prefix + (!/[1-9]/.test(value) || !/\d(?:px|v[wh])\b/.test(value)
        ? value
        : value.replace(/^(.*?)(\s*!important)?$/, (_value, size, priority = '') =>
            `calc(${size.trim()} + 2px)${priority}`)))
    .replace(/(\bfont-weight\s*:\s*)(\d+|normal\b|bold\b)/g, (_, prefix, weight) => prefix + heavierWeight(weight))
    .replace(/(\bfont\s*:\s*)(\d+)\s+([\d.]+)px(?=\b|\/)/g, (_, prefix, weight, size) =>
      `${prefix}${heavierWeight(weight)} ${Number(size) + 2}px`);
}
