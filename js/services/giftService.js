/**
 * First-Order Gift Engine
 *
 * Rules:
 * 1. Admin must explicitly enable `firstOrderGift.enabled` in Admin Panel.
 * 2. Admin must select a valid gift product.
 * 3. User must be signed in with a profile whose `orderCount === 0` (first order).
 * 4. If admin disallows it, returns null — user receives no gift and zero mention exists on the site.
 */
export function evaluateFirstOrderGift(user, userProfile, promoSettings, products = []) {
  if (!user || !promoSettings?.firstOrderGift?.enabled) {
    return null;
  }

  const orderCount = Number(userProfile?.orderCount ?? 0);
  if (orderCount > 0) {
    return null;
  }

  const giftProductId = promoSettings.firstOrderGift.productId;
  if (!giftProductId) {
    return null;
  }

  const matched = products.find((p) => p.id === giftProductId);
  if (matched) {
    return {
      productId: matched.id,
      nameBn: matched.nameBn,
      nameEn: matched.nameEn,
      weightLabel: matched.weightLabel,
    };
  }

  if (promoSettings.firstOrderGift.giftName) {
    return {
      productId: giftProductId,
      nameBn: promoSettings.firstOrderGift.giftName,
      nameEn: promoSettings.firstOrderGift.giftName,
      weightLabel: promoSettings.firstOrderGift.giftWeight || "",
    };
  }

  return null;
}
