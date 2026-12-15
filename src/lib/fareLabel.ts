const INR = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

export function fareLabel({ min, max }: { min: number; max?: number }) {
  if (max == null) return `From ₹${INR.format(min)}`;
  return max === min ? `₹${INR.format(min)}` : `₹${INR.format(min)}–${INR.format(max)}`;
}
