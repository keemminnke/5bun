/**
 * Seed the Seongsu demo world.
 *
 * Re-runnable: wipes every table and rebuilds, so `npm run db:seed` (or the in-app
 * Demo Reset button) re-anchors every `observed_at` to "now". That matters when you
 * record the demo video hours after seeding — the hero card must still say "3분 전".
 */
import { loadEnvFiles } from "@/lib/env";
import { computeConfidence } from "@/lib/inventory/confidence";
import { isoMinusMinutes, isoPlusMinutes } from "@/lib/time";
import type { ConnectorStatus, InventorySource } from "./schema";

loadEnvFiles();

type ProductSeed = {
  id: string;
  name: string;
  brand: string;
  category: string;
  color: string;
  size: string;
  gender: "MEN" | "WOMEN" | "UNISEX";
  price: number;
  unitCost: number;
  description: string;
  /** Constraint tags the gift search filters on. See `products.tags` in the schema. */
  tags?: string[];
};

type StockSeed = {
  storeId: string;
  productId: string;
  quantity: number;
  source: InventorySource;
  ageMinutes: number;
  /** Day offsets (from today, backwards) on which one unit sold. Drives velocity. */
  salesDayOffsets?: number[];
};

const PRODUCTS: ProductSeed[] = [
  // ── the hero family: 흰색 남성 M 셔츠 (다른 가격 · 거리 · freshness) ──
  { id: "p_shirt_ox_wh_m", name: "코튼 옥스퍼드 셔츠", brand: "BASIC EDIT", category: "SHIRT", color: "화이트", size: "M", gender: "MEN", price: 39000, unitCost: 21000, description: "구김이 적은 옥스퍼드 원단, 면접·오피스용 기본 셔츠" },
  { id: "p_shirt_ox_wh_l", name: "코튼 옥스퍼드 셔츠", brand: "BASIC EDIT", category: "SHIRT", color: "화이트", size: "L", gender: "MEN", price: 39000, unitCost: 21000, description: "구김이 적은 옥스퍼드 원단, 면접·오피스용 기본 셔츠" },
  { id: "p_shirt_ox_lb_m", name: "코튼 옥스퍼드 셔츠", brand: "BASIC EDIT", category: "SHIRT", color: "라이트블루", size: "M", gender: "MEN", price: 39000, unitCost: 21000, description: "옥스퍼드 원단 라이트블루 컬러" },
  { id: "p_shirt_dress_wh_m", name: "슬림핏 드레스 셔츠", brand: "SHIRT LAB", category: "SHIRT", color: "화이트", size: "M", gender: "MEN", price: 45000, unitCost: 25000, description: "포멀한 슬림 실루엣, 정장 착용에 적합" },
  { id: "p_shirt_dress_wh_l", name: "슬림핏 드레스 셔츠", brand: "SHIRT LAB", category: "SHIRT", color: "화이트", size: "L", gender: "MEN", price: 45000, unitCost: 25000, description: "포멀한 슬림 실루엣, 정장 착용에 적합" },
  { id: "p_shirt_daily_wh_m", name: "데일리 베이직 셔츠", brand: "DAILY WEAR", category: "SHIRT", color: "화이트", size: "M", gender: "MEN", price: 32000, unitCost: 17000, description: "가성비 좋은 데일리 화이트 셔츠" },
  { id: "p_shirt_daily_wh_s", name: "데일리 베이직 셔츠", brand: "DAILY WEAR", category: "SHIRT", color: "화이트", size: "S", gender: "MEN", price: 32000, unitCost: 17000, description: "가성비 좋은 데일리 화이트 셔츠" },
  { id: "p_shirt_noiron_wh_m", name: "논아이론 드레스 셔츠", brand: "BASIC EDIT", category: "SHIRT", color: "화이트", size: "M", gender: "MEN", price: 59000, unitCost: 33000, description: "다림질이 필요 없는 프리미엄 라인" },
  { id: "p_shirt_ivory_m", name: "소프트 아이보리 셔츠", brand: "BASIC EDIT", category: "SHIRT", color: "아이보리", size: "M", gender: "MEN", price: 42000, unitCost: 23000, description: "화이트보다 톤 다운된 아이보리 셔츠" },
  { id: "p_shirt_stripe_m", name: "스트라이프 셔츠", brand: "SHIRT LAB", category: "SHIRT", color: "블루스트라이프", size: "M", gender: "MEN", price: 48000, unitCost: 26000, description: "얇은 스트라이프 패턴 셔츠" },
  { id: "p_shirt_black_m", name: "블랙 포플린 셔츠", brand: "DAILY WEAR", category: "SHIRT", color: "블랙", size: "M", gender: "MEN", price: 35000, unitCost: 18000, description: "매트한 블랙 포플린 셔츠" },
  { id: "p_shirt_ox_wh_m_w", name: "여성 옥스퍼드 셔츠", brand: "BASIC EDIT", category: "SHIRT", color: "화이트", size: "M", gender: "WOMEN", price: 38000, unitCost: 20000, description: "여성 핏 화이트 옥스퍼드 셔츠" },

  // ── tees ──
  { id: "p_tee_wh_m", name: "무지 코튼 티셔츠", brand: "BASIC EDIT", category: "TSHIRT", color: "화이트", size: "M", gender: "UNISEX", price: 19000, unitCost: 8000, description: "20수 코튼 기본 티셔츠" },
  { id: "p_tee_bk_m", name: "무지 코튼 티셔츠", brand: "BASIC EDIT", category: "TSHIRT", color: "블랙", size: "M", gender: "UNISEX", price: 19000, unitCost: 8000, description: "20수 코튼 기본 티셔츠" },
  { id: "p_tee_gr_l", name: "오버핏 티셔츠", brand: "DAILY WEAR", category: "TSHIRT", color: "그레이", size: "L", gender: "UNISEX", price: 24000, unitCost: 11000, description: "루즈한 오버핏 실루엣" },
  { id: "p_tee_navy_m", name: "포켓 티셔츠", brand: "SHIRT LAB", category: "TSHIRT", color: "네이비", size: "M", gender: "MEN", price: 22000, unitCost: 10000, description: "가슴 포켓 디테일" },

  // ── knit ──
  { id: "p_knit_bg_m", name: "크루넥 니트", brand: "BASIC EDIT", category: "KNIT", color: "베이지", size: "M", gender: "MEN", price: 49000, unitCost: 27000, description: "울 혼방 크루넥 니트" },
  { id: "p_knit_bk_l", name: "브이넥 니트", brand: "DAILY WEAR", category: "KNIT", color: "블랙", size: "L", gender: "MEN", price: 52000, unitCost: 28000, description: "얇은 브이넥 니트" },
  { id: "p_knit_cr_m", name: "케이블 니트", brand: "SHIRT LAB", category: "KNIT", color: "크림", size: "M", gender: "UNISEX", price: 55000, unitCost: 30000, description: "케이블 패턴 니트" },

  // ── outer ──
  { id: "p_jk_blazer_navy_m", name: "싱글 블레이저", brand: "BASIC EDIT", category: "JACKET", color: "네이비", size: "M", gender: "MEN", price: 129000, unitCost: 68000, description: "면접·오피스용 싱글 블레이저" },
  { id: "p_jk_denim_m", name: "데님 자켓", brand: "DAILY WEAR", category: "JACKET", color: "인디고", size: "M", gender: "UNISEX", price: 89000, unitCost: 45000, description: "논워시 데님 자켓" },
  { id: "p_jk_blazer_bk_l", name: "테일러드 블레이저", brand: "SHIRT LAB", category: "JACKET", color: "블랙", size: "L", gender: "MEN", price: 135000, unitCost: 71000, description: "테일러드 핏 블레이저" },

  // ── pants ──
  { id: "p_pt_slacks_bk_m", name: "테이퍼드 슬랙스", brand: "BASIC EDIT", category: "PANTS", color: "블랙", size: "M", gender: "MEN", price: 59000, unitCost: 31000, description: "구김 적은 테이퍼드 슬랙스" },
  { id: "p_pt_slacks_gr_l", name: "테이퍼드 슬랙스", brand: "SHIRT LAB", category: "PANTS", color: "그레이", size: "L", gender: "MEN", price: 59000, unitCost: 31000, description: "구김 적은 테이퍼드 슬랙스" },
  { id: "p_pt_denim_blue_m", name: "스트레이트 데님", brand: "DAILY WEAR", category: "PANTS", color: "인디고", size: "M", gender: "UNISEX", price: 69000, unitCost: 35000, description: "스트레이트 핏 데님" },
  { id: "p_pt_chino_bg_m", name: "치노 팬츠", brand: "BASIC EDIT", category: "PANTS", color: "베이지", size: "M", gender: "MEN", price: 45000, unitCost: 23000, description: "코튼 치노 팬츠" },

  // ── shoes ──
  { id: "p_sh_loafer_bk_270", name: "레더 로퍼", brand: "BASIC EDIT", category: "SHOES", color: "블랙", size: "270", gender: "MEN", price: 119000, unitCost: 62000, description: "소가죽 페니 로퍼" },
  { id: "p_sh_sneaker_wh_270", name: "레더 스니커즈", brand: "DAILY WEAR", category: "SHOES", color: "화이트", size: "270", gender: "UNISEX", price: 89000, unitCost: 44000, description: "미니멀 화이트 스니커즈" },
  { id: "p_sh_derby_bk_265", name: "더비 슈즈", brand: "SHIRT LAB", category: "SHOES", color: "블랙", size: "265", gender: "MEN", price: 139000, unitCost: 73000, description: "정장용 더비 슈즈" },

  // ── accessory ──
  { id: "p_ac_tie_navy", name: "실크 타이", brand: "SHIRT LAB", category: "ACCESSORY", color: "네이비", size: "FREE", gender: "MEN", price: 29000, unitCost: 13000, description: "면접용 무지 실크 타이" },
  { id: "p_ac_belt_bk", name: "레더 벨트", brand: "BASIC EDIT", category: "ACCESSORY", color: "블랙", size: "FREE", gender: "MEN", price: 39000, unitCost: 19000, description: "소가죽 정장 벨트" },
  { id: "p_ac_socks_wh", name: "드레스 삭스", brand: "BASIC EDIT", category: "ACCESSORY", color: "화이트", size: "FREE", gender: "UNISEX", price: 9000, unitCost: 3000, description: "면 혼방 드레스 삭스" },
  { id: "p_ac_cardholder", name: "레더 카드홀더", brand: "SHIRT LAB", category: "ACCESSORY", color: "브라운", size: "FREE", gender: "UNISEX", price: 45000, unitCost: 22000, description: "소가죽 카드홀더" },
  { id: "p_dr_shirt_dress_wh", name: "셔츠 원피스", brand: "DAILY WEAR", category: "DRESS", color: "화이트", size: "M", gender: "WOMEN", price: 69000, unitCost: 36000, description: "롱 셔츠 원피스" },

  // ── 성수 로컬 기념품·선물 (시나리오 1·2·3) ──
  { id: "p_gift_dripbag_set", name: "로컬 로스터리 드립백 선물세트", brand: "SEONGSU ROASTERY", category: "COFFEE", color: "크래프트", size: "10개입", gender: "UNISEX", price: 28000, unitCost: 13000, description: "성수 로스터리에서 직접 볶은 원두를 드립백으로 포장한 선물세트", tags: ["local_made", "carry_on_safe", "packable_small", "functional", "minimal", "neutral_tone"] },
  { id: "p_gift_coldbrew_bottle", name: "콜드브루 원액 보틀", brand: "SEONGSU ROASTERY", category: "COFFEE", color: "브라운", size: "500ml", gender: "UNISEX", price: 21000, unitCost: 9000, description: "500ml 액체 — 기내 반입 제한 대상", tags: ["local_made", "liquid"] },
  { id: "p_gift_beans_single", name: "싱글오리진 원두 200g", brand: "SEONGSU ROASTERY", category: "COFFEE", color: "크래프트", size: "200g", gender: "UNISEX", price: 42000, unitCost: 20000, description: "한정 로트 싱글오리진", tags: ["local_made", "carry_on_safe", "packable_small"] },
  { id: "p_gift_mug_ceramic", name: "성수 세라믹 머그", brand: "SEONGSU CERAMIC", category: "HOMEWARE", color: "오프화이트", size: "300ml", gender: "UNISEX", price: 32000, unitCost: 15000, description: "성수 공방에서 물레로 성형한 머그", tags: ["local_made", "handmade", "functional", "minimal", "neutral_tone", "fragile"] },

  { id: "p_gift_keyring_leather", name: "성수 수제화 가죽 키링", brand: "SEONGSU HANDCRAFT", category: "LEATHER", color: "브라운", size: "FREE", gender: "UNISEX", price: 35000, unitCost: 16000, description: "성수 수제화 공방의 자투리 가죽으로 만든 키링. 각인 각각 다름", tags: ["local_made", "handmade", "carry_on_safe", "packable_small", "functional", "minimal", "neutral_tone"] },
  { id: "p_gift_cardholder_leather", name: "가죽 카드지갑", brand: "SEONGSU HANDCRAFT", category: "LEATHER", color: "탠", size: "FREE", gender: "UNISEX", price: 58000, unitCost: 27000, description: "식물성 태닝 가죽 카드지갑", tags: ["local_made", "handmade", "carry_on_safe", "functional", "minimal", "neutral_tone"] },
  { id: "p_gift_leather_tray", name: "가죽 소품 트레이", brand: "SEONGSU HANDCRAFT", category: "LEATHER", color: "다크브라운", size: "FREE", gender: "UNISEX", price: 42000, unitCost: 19000, description: "책상 위 소품 정리용 가죽 트레이", tags: ["local_made", "handmade", "functional", "neutral_tone"] },

  { id: "p_gift_sticker_note_set", name: "서울 스티커·노트 세트", brand: "INDEPENDENT SEOUL", category: "STATIONERY", color: "멀티", size: "A6", gender: "UNISEX", price: 22000, unitCost: 9000, description: "독립 문구 브랜드의 서울 드로잉 스티커와 노트 구성", tags: ["local_made", "carry_on_safe", "packable_small", "minimal"] },
  { id: "p_gift_brass_bookmark", name: "황동 북마크 세트", brand: "INDEPENDENT SEOUL", category: "STATIONERY", color: "황동", size: "FREE", gender: "UNISEX", price: 24000, unitCost: 10000, description: "쓸수록 색이 깊어지는 황동 북마크 3종", tags: ["local_made", "handmade", "carry_on_safe", "packable_small", "functional", "minimal", "neutral_tone"] },
  { id: "p_gift_notebook_riso", name: "성수 리소 인쇄 노트", brand: "INDEPENDENT SEOUL", category: "STATIONERY", color: "아이보리", size: "A5", gender: "UNISEX", price: 16000, unitCost: 6000, description: "리소그래피로 찍은 성수 지도 표지 노트", tags: ["local_made", "carry_on_safe", "packable_small", "minimal", "neutral_tone"] },
  { id: "p_gift_linen_pouch", name: "리넨 파우치", brand: "INDEPENDENT SEOUL", category: "ACCESSORY", color: "오트밀", size: "M", gender: "UNISEX", price: 29000, unitCost: 12000, description: "성수 소잉 스튜디오에서 만든 리넨 파우치", tags: ["local_made", "handmade", "carry_on_safe", "packable_small", "functional", "minimal", "neutral_tone"] },
  { id: "p_gift_tumbler_steel", name: "무광 스테인리스 텀블러", brand: "INDEPENDENT SEOUL", category: "HOMEWARE", color: "그레이", size: "350ml", gender: "UNISEX", price: 42000, unitCost: 19000, description: "무광 마감 보온 텀블러", tags: ["local_made", "carry_on_safe", "functional", "minimal", "neutral_tone"] },
  { id: "p_gift_perfume_signature", name: "성수 시그니처 퍼퓸", brand: "SEONGSU ATELIER", category: "FRAGRANCE", color: "클리어", size: "30ml", gender: "UNISEX", price: 68000, unitCost: 30000, description: "성수 아틀리에 시그니처 향", tags: ["local_made", "fragrance", "liquid"] },
  { id: "p_gift_airport_keychain", name: "서울 기념품 열쇠고리", brand: "SOUVENIR CO", category: "ACCESSORY", color: "멀티", size: "FREE", gender: "UNISEX", price: 9000, unitCost: 2000, description: "대량 생산 관광 기념품", tags: ["mass_produced", "carry_on_safe", "packable_small"] },
];

const STOCK: StockSeed[] = [
  // store_1 — POS 연동 정상, 가장 가깝고 가장 신선함
  { storeId: "store_1", productId: "p_shirt_ox_wh_m", quantity: 2, source: "POS", ageMinutes: 3, salesDayOffsets: [1, 3, 4, 7, 9, 11, 13] },
  { storeId: "store_1", productId: "p_shirt_ox_wh_l", quantity: 4, source: "POS", ageMinutes: 3, salesDayOffsets: [2, 6, 10] },
  { storeId: "store_1", productId: "p_shirt_ox_lb_m", quantity: 3, source: "POS", ageMinutes: 8, salesDayOffsets: [5, 12] },
  { storeId: "store_1", productId: "p_shirt_noiron_wh_m", quantity: 5, source: "POS", ageMinutes: 12, salesDayOffsets: [3, 8] },
  { storeId: "store_1", productId: "p_shirt_ivory_m", quantity: 2, source: "POS", ageMinutes: 6, salesDayOffsets: [4, 9] },
  { storeId: "store_1", productId: "p_shirt_ox_wh_m_w", quantity: 3, source: "POS", ageMinutes: 10, salesDayOffsets: [6] },
  { storeId: "store_1", productId: "p_tee_wh_m", quantity: 8, source: "POS", ageMinutes: 15, salesDayOffsets: [1, 2, 5, 8, 11] },
  { storeId: "store_1", productId: "p_tee_bk_m", quantity: 6, source: "POS", ageMinutes: 15, salesDayOffsets: [2, 7] },
  { storeId: "store_1", productId: "p_knit_bg_m", quantity: 3, source: "POS", ageMinutes: 22, salesDayOffsets: [9] },
  { storeId: "store_1", productId: "p_jk_blazer_navy_m", quantity: 2, source: "POS", ageMinutes: 30, salesDayOffsets: [5, 13] },
  { storeId: "store_1", productId: "p_pt_slacks_bk_m", quantity: 1, source: "POS", ageMinutes: 25, salesDayOffsets: [1, 4, 6, 10, 12] },
  { storeId: "store_1", productId: "p_pt_chino_bg_m", quantity: 4, source: "POS", ageMinutes: 25, salesDayOffsets: [7] },
  { storeId: "store_1", productId: "p_sh_loafer_bk_270", quantity: 2, source: "POS", ageMinutes: 40, salesDayOffsets: [3, 11] },
  { storeId: "store_1", productId: "p_ac_tie_navy", quantity: 6, source: "POS", ageMinutes: 40, salesDayOffsets: [2, 9] },
  { storeId: "store_1", productId: "p_ac_belt_bk", quantity: 3, source: "POS", ageMinutes: 45, salesDayOffsets: [8] },
  { storeId: "store_1", productId: "p_ac_socks_wh", quantity: 12, source: "POS", ageMinutes: 45, salesDayOffsets: [1, 3, 5, 7] },

  // store_2 — 점주 직접 확인, 연동 degraded
  { storeId: "store_2", productId: "p_shirt_dress_wh_m", quantity: 3, source: "MERCHANT_CONFIRMED", ageMinutes: 40, salesDayOffsets: [2, 5, 9, 12] },
  { storeId: "store_2", productId: "p_shirt_dress_wh_l", quantity: 2, source: "MERCHANT_CONFIRMED", ageMinutes: 40, salesDayOffsets: [6] },
  { storeId: "store_2", productId: "p_shirt_stripe_m", quantity: 4, source: "MERCHANT_CONFIRMED", ageMinutes: 55, salesDayOffsets: [3, 10] },
  { storeId: "store_2", productId: "p_shirt_black_m", quantity: 2, source: "MERCHANT_CONFIRMED", ageMinutes: 60, salesDayOffsets: [4] },
  { storeId: "store_2", productId: "p_tee_navy_m", quantity: 5, source: "MERCHANT_CONFIRMED", ageMinutes: 90, salesDayOffsets: [1, 8] },
  { storeId: "store_2", productId: "p_knit_cr_m", quantity: 2, source: "MERCHANT_CONFIRMED", ageMinutes: 100, salesDayOffsets: [7] },
  { storeId: "store_2", productId: "p_jk_blazer_bk_l", quantity: 1, source: "MERCHANT_CONFIRMED", ageMinutes: 110, salesDayOffsets: [5, 11] },
  { storeId: "store_2", productId: "p_pt_slacks_gr_l", quantity: 3, source: "MERCHANT_CONFIRMED", ageMinutes: 120, salesDayOffsets: [2, 9] },
  { storeId: "store_2", productId: "p_pt_denim_blue_m", quantity: 4, source: "MERCHANT_CONFIRMED", ageMinutes: 130, salesDayOffsets: [6] },
  { storeId: "store_2", productId: "p_sh_derby_bk_265", quantity: 1, source: "MERCHANT_CONFIRMED", ageMinutes: 180, salesDayOffsets: [4, 13] },
  { storeId: "store_2", productId: "p_ac_cardholder", quantity: 5, source: "MERCHANT_CONFIRMED", ageMinutes: 180, salesDayOffsets: [10] },
  { storeId: "store_2", productId: "p_dr_shirt_dress_wh", quantity: 2, source: "MERCHANT_CONFIRMED", ageMinutes: 200, salesDayOffsets: [8] },

  // store_3 — CSV 업로드 위주, 실시간 연동 없음 (가장 싸지만 가장 안 믿을 만함)
  { storeId: "store_3", productId: "p_shirt_daily_wh_m", quantity: 4, source: "CSV_UPLOAD", ageMinutes: 26 * 60, salesDayOffsets: [3, 6, 9] },
  { storeId: "store_3", productId: "p_shirt_daily_wh_s", quantity: 3, source: "CSV_UPLOAD", ageMinutes: 26 * 60, salesDayOffsets: [5] },
  { storeId: "store_3", productId: "p_tee_gr_l", quantity: 6, source: "CSV_UPLOAD", ageMinutes: 26 * 60, salesDayOffsets: [2, 7, 11] },
  { storeId: "store_3", productId: "p_knit_bk_l", quantity: 2, source: "CSV_UPLOAD", ageMinutes: 26 * 60, salesDayOffsets: [8] },
  { storeId: "store_3", productId: "p_jk_denim_m", quantity: 1, source: "CSV_UPLOAD", ageMinutes: 26 * 60, salesDayOffsets: [4, 12] },
  { storeId: "store_3", productId: "p_pt_denim_blue_m", quantity: 2, source: "CSV_UPLOAD", ageMinutes: 26 * 60, salesDayOffsets: [9] },
  { storeId: "store_3", productId: "p_sh_sneaker_wh_270", quantity: 3, source: "CSV_UPLOAD", ageMinutes: 26 * 60, salesDayOffsets: [1, 10] },
  { storeId: "store_3", productId: "p_ac_socks_wh", quantity: 20, source: "CSV_UPLOAD", ageMinutes: 26 * 60, salesDayOffsets: [2, 5, 8] },
  { storeId: "store_3", productId: "p_shirt_ox_lb_m", quantity: 2, source: "MANUAL", ageMinutes: 180, salesDayOffsets: [6] },
  { storeId: "store_3", productId: "p_tee_wh_m", quantity: 5, source: "MANUAL", ageMinutes: 180, salesDayOffsets: [3, 11] },

  // store_4 — 성수 로스터리 랩 (POS 정상, 도보 6분)
  { storeId: "store_4", productId: "p_gift_dripbag_set", quantity: 8, source: "POS", ageMinutes: 4, salesDayOffsets: [1, 2, 4, 6, 9, 12] },
  { storeId: "store_4", productId: "p_gift_coldbrew_bottle", quantity: 6, source: "POS", ageMinutes: 4, salesDayOffsets: [2, 5, 8] },
  { storeId: "store_4", productId: "p_gift_beans_single", quantity: 4, source: "POS", ageMinutes: 10, salesDayOffsets: [3, 11] },
  { storeId: "store_4", productId: "p_gift_mug_ceramic", quantity: 5, source: "POS", ageMinutes: 12, salesDayOffsets: [7] },

  // store_5 — 성수 수제화 공방 (POS 정상, 도보 9분). 키링이 시나리오 2의 주인공.
  { storeId: "store_5", productId: "p_gift_keyring_leather", quantity: 3, source: "POS", ageMinutes: 6, salesDayOffsets: [1, 3, 5, 8, 10, 13] },
  { storeId: "store_5", productId: "p_gift_cardholder_leather", quantity: 4, source: "POS", ageMinutes: 8, salesDayOffsets: [4, 9] },
  { storeId: "store_5", productId: "p_gift_leather_tray", quantity: 2, source: "POS", ageMinutes: 20, salesDayOffsets: [6] },

  // store_6 — 독립문구 성수 (CSV 연동, 상태 불안정, 도보 12분)
  { storeId: "store_6", productId: "p_gift_sticker_note_set", quantity: 6, source: "MERCHANT_CONFIRMED", ageMinutes: 25, salesDayOffsets: [1, 4, 7, 11] },
  { storeId: "store_6", productId: "p_gift_perfume_signature", quantity: 2, source: "MERCHANT_CONFIRMED", ageMinutes: 30, salesDayOffsets: [5] },
  { storeId: "store_6", productId: "p_gift_airport_keychain", quantity: 20, source: "MERCHANT_CONFIRMED", ageMinutes: 30, salesDayOffsets: [2, 3, 6, 9] },
  { storeId: "store_6", productId: "p_gift_linen_pouch", quantity: 3, source: "MERCHANT_CONFIRMED", ageMinutes: 180, salesDayOffsets: [8] },
  { storeId: "store_6", productId: "p_gift_tumbler_steel", quantity: 5, source: "MERCHANT_CONFIRMED", ageMinutes: 180, salesDayOffsets: [10] },
  { storeId: "store_6", productId: "p_gift_brass_bookmark", quantity: 4, source: "CSV_UPLOAD", ageMinutes: 26 * 60, salesDayOffsets: [6] },
  { storeId: "store_6", productId: "p_gift_notebook_riso", quantity: 10, source: "CSV_UPLOAD", ageMinutes: 26 * 60, salesDayOffsets: [3, 12] },
];

const REORDER_RULES = [
  // 히어로 상품: 픽업 직후 실물 1개가 되어야 reorder point 2 아래로 내려간다.
  { storeId: "store_1", productId: "p_shirt_ox_wh_m", reorderPoint: 2, targetStock: 11, safetyStock: 2, supplierId: "sup_1" },
  { storeId: "store_1", productId: "p_pt_slacks_bk_m", reorderPoint: 3, targetStock: 8, safetyStock: 2, supplierId: "sup_1" },
  { storeId: "store_1", productId: "p_shirt_ivory_m", reorderPoint: 2, targetStock: 8, safetyStock: 1, supplierId: "sup_1" },
  { storeId: "store_1", productId: "p_shirt_ox_wh_l", reorderPoint: 3, targetStock: 10, safetyStock: 2, supplierId: "sup_1" },
  { storeId: "store_1", productId: "p_jk_blazer_navy_m", reorderPoint: 2, targetStock: 6, safetyStock: 1, supplierId: "sup_2" },
  { storeId: "store_1", productId: "p_sh_loafer_bk_270", reorderPoint: 2, targetStock: 6, safetyStock: 1, supplierId: "sup_2" },
  { storeId: "store_1", productId: "p_tee_wh_m", reorderPoint: 5, targetStock: 20, safetyStock: 4, supplierId: "sup_1" },
  { storeId: "store_2", productId: "p_shirt_dress_wh_m", reorderPoint: 2, targetStock: 10, safetyStock: 2, supplierId: "sup_2" },
  { storeId: "store_2", productId: "p_jk_blazer_bk_l", reorderPoint: 2, targetStock: 5, safetyStock: 1, supplierId: "sup_2" },
  { storeId: "store_2", productId: "p_sh_derby_bk_265", reorderPoint: 2, targetStock: 4, safetyStock: 1, supplierId: "sup_3" },
  { storeId: "store_3", productId: "p_shirt_daily_wh_m", reorderPoint: 3, targetStock: 12, safetyStock: 3, supplierId: "sup_3" },
  { storeId: "store_3", productId: "p_jk_denim_m", reorderPoint: 2, targetStock: 5, safetyStock: 1, supplierId: "sup_3" },
];

export async function seed(): Promise<{ seededAt: string; counts: Record<string, number> }> {
  const { db, sqlite } = await import("./index");
  const s = await import("./schema");
  const now = new Date();
  const nowIsoStr = now.toISOString();

  // Wipe in FK-safe order.
  sqlite.pragma("foreign_keys = OFF");
  for (const table of [
    "consent_events",
    "consent_requests",
    "preference_profiles",
    "agent_actions",
    "customer_service_cases",
    "customer_messages",
    "customer_conversations",
    "store_policies",
    "agent_recommendations",
    "purchase_order_events",
    "purchase_order_items",
    "purchase_orders",
    "reorder_rules",
    "stock_movements",
    "hold_events",
    "holds",
    "inventory_snapshots",
    "suppliers",
    "products",
    "stores",
    "merchant_users",
    "merchants",
    "agent_call_logs",
    "demo_state",
  ]) {
    sqlite.prepare(`DELETE FROM ${table}`).run();
  }
  sqlite.pragma("foreign_keys = ON");

  await db.insert(s.merchants).values([
    { id: "merchant_1", name: "베이직 성수", ownerName: "김성수", createdAt: nowIsoStr },
    { id: "merchant_2", name: "성수 셔츠랩", ownerName: "이지훈", createdAt: nowIsoStr },
    { id: "merchant_3", name: "뚝섬 데일리웨어", ownerName: "최민아", createdAt: nowIsoStr },
    { id: "merchant_4", name: "성수 로스터리 랩", ownerName: "한도윤", createdAt: nowIsoStr },
    { id: "merchant_5", name: "성수 수제화 공방", ownerName: "오세라", createdAt: nowIsoStr },
    { id: "merchant_6", name: "독립문구 성수", ownerName: "윤가온", createdAt: nowIsoStr },
  ]);

  await db.insert(s.merchantUsers).values([
    { id: "user_owner_1", merchantId: "merchant_1", name: "김성수 (점주)", role: "OWNER", createdAt: nowIsoStr },
    { id: "user_staff_1", merchantId: "merchant_1", name: "박지현 (직원)", role: "STAFF", createdAt: nowIsoStr },
    { id: "user_owner_2", merchantId: "merchant_2", name: "이지훈 (점주)", role: "OWNER", createdAt: nowIsoStr },
    { id: "user_owner_3", merchantId: "merchant_3", name: "최민아 (점주)", role: "OWNER", createdAt: nowIsoStr },
    { id: "user_owner_4", merchantId: "merchant_4", name: "한도윤 (점주)", role: "OWNER", createdAt: nowIsoStr },
    { id: "user_owner_5", merchantId: "merchant_5", name: "오세라 (점주)", role: "OWNER", createdAt: nowIsoStr },
    { id: "user_owner_6", merchantId: "merchant_6", name: "윤가온 (점주)", role: "OWNER", createdAt: nowIsoStr },
  ]);

  await db.insert(s.stores).values([
    {
      id: "store_1",
      merchantId: "merchant_1",
      name: "베이직 성수 플래그십",
      address: "서울 성동구 성수이로 118 1층",
      latitude: 37.5485,
      longitude: 127.0583,
      openTime: "11:00",
      closeTime: "21:00",
      hoursNote: "연중무휴 11:00–21:00",
      phone: "02-464-0101",
      connectorStatus: "HEALTHY" as ConnectorStatus,
      connectorKind: "POS",
      createdAt: nowIsoStr,
    },
    {
      id: "store_2",
      merchantId: "merchant_2",
      name: "성수 셔츠랩",
      address: "서울 성동구 연무장길 45 2층",
      latitude: 37.541,
      longitude: 127.064,
      openTime: "12:00",
      closeTime: "22:00",
      hoursNote: "월요일 휴무, 12:00–22:00",
      phone: "02-464-0202",
      connectorStatus: "DEGRADED" as ConnectorStatus,
      connectorKind: "POS",
      createdAt: nowIsoStr,
    },
    {
      id: "store_3",
      merchantId: "merchant_3",
      name: "뚝섬 데일리웨어",
      address: "서울 성동구 뚝섬로1길 30",
      latitude: 37.5372,
      longitude: 127.0448,
      openTime: "10:30",
      closeTime: "20:00",
      hoursNote: "10:30–20:00",
      phone: "02-464-0303",
      connectorStatus: "NONE" as ConnectorStatus,
      connectorKind: "MANUAL",
      createdAt: nowIsoStr,
    },
    {
      id: "store_4",
      merchantId: "merchant_4",
      name: "성수 로스터리 랩",
      address: "서울 성동구 아차산로 17길 22 1층",
      latitude: 37.5477,
      longitude: 127.0585,
      openTime: "08:00",
      closeTime: "20:00",
      hoursNote: "매일 08:00–20:00",
      phone: "02-464-0404",
      connectorStatus: "HEALTHY" as ConnectorStatus,
      connectorKind: "POS",
      createdAt: nowIsoStr,
    },
    {
      id: "store_5",
      merchantId: "merchant_5",
      name: "성수 수제화 공방",
      address: "서울 성동구 성수이로14길 9 1층",
      latitude: 37.5412,
      longitude: 127.0615,
      openTime: "11:00",
      closeTime: "20:00",
      hoursNote: "일요일 휴무, 11:00–20:00",
      phone: "02-464-0505",
      connectorStatus: "HEALTHY" as ConnectorStatus,
      connectorKind: "POS",
      createdAt: nowIsoStr,
    },
    {
      id: "store_6",
      merchantId: "merchant_6",
      name: "독립문구 성수",
      address: "서울 성동구 서울숲2길 18-3",
      latitude: 37.5507,
      longitude: 127.0493,
      openTime: "12:00",
      closeTime: "21:00",
      hoursNote: "월요일 휴무, 12:00–21:00",
      phone: "02-464-0606",
      connectorStatus: "DEGRADED" as ConnectorStatus,
      connectorKind: "CSV",
      createdAt: nowIsoStr,
    },
  ]);

  await db.insert(s.suppliers).values([
    { id: "sup_1", name: "성수 어패럴 도매", leadTimeDays: 3, minimumOrderQuantity: 5, contactStub: "sales@seongsu-apparel.example (모의)", createdAt: nowIsoStr },
    { id: "sup_2", name: "한강 텍스타일", leadTimeDays: 5, minimumOrderQuantity: 10, contactStub: "order@hangang-textile.example (모의)", createdAt: nowIsoStr },
    { id: "sup_3", name: "동대문 패브릭", leadTimeDays: 2, minimumOrderQuantity: 3, contactStub: "ddm-fabric@example.com (모의)", createdAt: nowIsoStr },
  ]);

  await db.insert(s.products).values(
    PRODUCTS.map((p, i) => ({
      ...p,
      // The gift scenarios quote this code out loud, so it has to be readable.
      sku: p.id === "p_gift_keyring_leather" ? "KEYRING-SS-02" : `5B-${String(i + 1).padStart(4, "0")}`,
      tags: JSON.stringify(p.tags ?? []),
      createdAt: nowIsoStr,
    })),
  );

  const storeConnector: Record<string, ConnectorStatus> = {
    store_1: "HEALTHY",
    store_2: "DEGRADED",
    store_3: "NONE",
    store_4: "HEALTHY",
    store_5: "HEALTHY",
    store_6: "DEGRADED",
  };

  const snapshots = STOCK.map((row, i) => {
    const observedAt = isoMinusMinutes(row.ageMinutes, now);
    const connectorStatus = storeConnector[row.storeId];
    const confidence = computeConfidence({
      source: row.source,
      observedAt,
      quantity: row.quantity,
      connectorStatus,
      now: nowIsoStr,
    });
    return {
      id: `snap_seed_${String(i + 1).padStart(3, "0")}`,
      storeId: row.storeId,
      productId: row.productId,
      quantity: row.quantity,
      source: row.source,
      observedAt,
      confidence: confidence.score,
      connectorStatus,
      note: "seed",
      createdAt: nowIsoStr,
    };
  });
  await db.insert(s.inventorySnapshots).values(snapshots);

  // Trailing sales history — this is what velocity / days-of-cover are computed from.
  const movements: Array<typeof s.stockMovements.$inferInsert> = [];
  let movementSeq = 0;
  for (const row of STOCK) {
    for (const dayOffset of row.salesDayOffsets ?? []) {
      movementSeq += 1;
      const occurredAt = new Date(
        now.getTime() - dayOffset * 24 * 60 * 60 * 1000 + (movementSeq % 7) * 37 * 60 * 1000,
      ).toISOString();
      movements.push({
        id: `mv_seed_${String(movementSeq).padStart(4, "0")}`,
        storeId: row.storeId,
        productId: row.productId,
        type: "SALE",
        quantityDelta: -1,
        source: "SEED",
        referenceId: null,
        occurredAt,
        note: "과거 판매 이력 (시드)",
      });
    }
  }
  await db.insert(s.stockMovements).values(movements);

  await db.insert(s.reorderRules).values(
    REORDER_RULES.map((r, i) => ({ id: `rule_${String(i + 1).padStart(3, "0")}`, ...r })),
  );

  await db.insert(s.storePolicies).values(buildPolicies(nowIsoStr));

  // 시나리오 2: another customer already holds one keyring, so the shop agent has to
  // answer "3 on hand, 1 reserved, 2 available" instead of just reading the shelf count.
  await db.insert(s.holds).values({
    id: "hold_seed_keyring",
    sessionId: "sess_seed_local_customer",
    customerName: "이서준",
    storeId: "store_5",
    productId: "p_gift_keyring_leather",
    quantity: 1,
    status: "CONFIRMED",
    requestedUntil: isoPlusMinutes(180, now),
    expiresAt: isoPlusMinutes(180, now),
    pickupCode: "5B-J4KP",
    inventoryObservedAt: isoMinusMinutes(6, now),
    reason: "STOCK_AVAILABLE",
    reasonDetail: "기존 고객 예약 (시드)",
    customerNote: null,
    idempotencyKey: "hold:seed:store_5:p_gift_keyring_leather",
    extensionCount: 0,
    createdAt: isoMinusMinutes(35, now),
    updatedAt: isoMinusMinutes(35, now),
  });
  await db.insert(s.holdEvents).values({
    id: "hev_seed_keyring",
    holdId: "hold_seed_keyring",
    actor: "MERCHANT_AGENT",
    fromStatus: "REQUESTED",
    toStatus: "CONFIRMED",
    note: "기존 고객 예약 (시드)",
    createdAt: isoMinusMinutes(35, now),
  });

  await db.insert(s.preferenceProfiles).values([
    {
      id: "prof_jiwon",
      personName: "지원",
      optInSharing: true,
      signalsJson: JSON.stringify({
        style: ["functional", "minimal"],
        colorTone: "neutral",
        categories: ["design_accessory", "stationery"],
        excludes: ["fragrance"],
        allergyConstraints: ["향료 알레르기 있음"],
        budgetComfort: 80000,
      }),
      note: "합성 데모 프로필. 실제 사용자의 데이터가 아닙니다.",
      createdAt: nowIsoStr,
    },
    {
      id: "prof_minseo",
      personName: "민서",
      // Sharing switched off — the request has to be refused before anything is read.
      optInSharing: false,
      signalsJson: JSON.stringify({
        style: ["casual"],
        colorTone: "bright",
        categories: ["beauty"],
        excludes: [],
        allergyConstraints: [],
        budgetComfort: 50000,
      }),
      note: "선호 공유를 꺼 둔 프로필. 연결 요청이 거부되는 경로를 보여줍니다.",
      createdAt: nowIsoStr,
    },
  ]);

  // One conversation already waiting in the inbox, so the merchant view isn't empty
  // before the demo generates its own.
  const convId = "conv_seed_1";
  const caseId = "case_seed_1";
  await db.insert(s.customerConversations).values({
    id: convId,
    storeId: "store_1",
    customerSessionId: "sess_seed_customer",
    customerName: "정하늘",
    relatedHoldId: null,
    status: "NEEDS_HUMAN",
    channel: "WEB_CHAT",
    subject: "지난주 구매한 셔츠 환불 문의",
    createdAt: isoMinusMinutes(95, now),
    updatedAt: isoMinusMinutes(92, now),
  });
  await db.insert(s.customerMessages).values([
    {
      id: "msg_seed_1",
      conversationId: convId,
      senderType: "CUSTOMER",
      content: "지난주에 산 셔츠를 환불하고 싶은데 영수증을 잃어버렸어요. 가능할까요?",
      metaJson: null,
      createdAt: isoMinusMinutes(95, now),
    },
    {
      id: "msg_seed_2",
      conversationId: convId,
      senderType: "AGENT",
      content:
        "환불은 매장 정책상 자동으로 처리해 드릴 수 없어 점주님께 전달했습니다. 확인 후 순서대로 답변드리겠습니다.",
      metaJson: JSON.stringify({ policyIds: ["pol_store_1_refund"], handoff: true }),
      createdAt: isoMinusMinutes(94, now),
    },
  ]);
  await db.insert(s.customerServiceCases).values({
    id: caseId,
    conversationId: convId,
    storeId: "store_1",
    category: "REFUND",
    priority: "HIGH",
    resolutionStatus: "NEEDS_HUMAN",
    assignedTo: null,
    summary: "영수증 없는 환불 요청. 정책상 자동 처리 불가 → 점주 확인 필요.",
    handoffReason: "환불·분쟁은 정책상 자동 실행 금지 대상",
    firstResponseSeconds: 42,
    createdAt: isoMinusMinutes(95, now),
    resolvedAt: null,
  });
  await db.insert(s.agentActions).values({
    id: "act_seed_1",
    caseId,
    conversationId: convId,
    holdId: null,
    actionType: "HANDOFF_TO_MERCHANT",
    toolName: "handoff_to_merchant",
    inputJson: JSON.stringify({ case_id: caseId, reason: "REFUND_REQUIRES_HUMAN" }),
    outputJson: JSON.stringify({ status: "NEEDS_HUMAN", assigned_to: null }),
    approvalRequired: true,
    approvedBy: null,
    status: "BLOCKED",
    policyIds: JSON.stringify(["pol_store_1_refund"]),
    createdAt: isoMinusMinutes(94, now),
  });

  await db.insert(s.demoState).values({
    id: "singleton",
    seededAt: nowIsoStr,
    lastResetAt: nowIsoStr,
    note: "모든 재고·상점·고객 데이터는 데모용 mock 입니다.",
  });

  return {
    seededAt: nowIsoStr,
    counts: {
      merchants: 6,
      stores: 6,
      products: PRODUCTS.length,
      inventorySnapshots: snapshots.length,
      stockMovements: movements.length,
      reorderRules: REORDER_RULES.length,
      suppliers: 3,
      storePolicies: buildPolicies(nowIsoStr).length,
      preferenceProfiles: 2,
    },
  };
}

function buildPolicies(nowIsoStr: string) {
  return [
    {
      id: "pol_store_1_extension",
      storeId: "store_1",
      policyType: "HOLD_EXTENSION" as const,
      approvedText:
        "예약은 영업 종료 시각 전까지 1회, 최대 60분까지 연장할 수 있습니다. 연장 시 재고를 다시 확인합니다.",
      structuredRules: JSON.stringify({
        autoApprove: true,
        maxExtensionMinutes: 60,
        maxExtensions: 1,
        mustEndBeforeClosing: true,
        requiresStockRecheck: true,
      }),
      approvedBy: "user_owner_1",
      version: 1,
      effectiveAt: nowIsoStr,
    },
    {
      id: "pol_store_1_cancel",
      storeId: "store_1",
      policyType: "CANCELLATION" as const,
      approvedText: "픽업 예정 시각 이전에는 예약을 무료로 취소할 수 있습니다.",
      structuredRules: JSON.stringify({ autoApprove: true, freeUntilPickupTime: true }),
      approvedBy: "user_owner_1",
      version: 1,
      effectiveAt: nowIsoStr,
    },
    {
      id: "pol_store_1_refund",
      storeId: "store_1",
      policyType: "REFUND" as const,
      approvedText:
        "환불은 구매 후 7일 이내, 영수증 또는 구매 내역 확인 시 매장에서 직접 처리합니다. AI가 자동으로 승인하지 않습니다.",
      structuredRules: JSON.stringify({ autoApprove: false, requiresHuman: true, windowDays: 7 }),
      approvedBy: "user_owner_1",
      version: 1,
      effectiveAt: nowIsoStr,
    },
    {
      id: "pol_store_1_pickup",
      storeId: "store_1",
      policyType: "PICKUP" as const,
      approvedText:
        "예약 상품은 1층 카운터에서 예약 코드를 말씀해 주시면 바로 확인됩니다. 결제는 매장에서 진행합니다.",
      structuredRules: JSON.stringify({ counter: "1층 카운터", requiresCode: true }),
      approvedBy: "user_owner_1",
      version: 1,
      effectiveAt: nowIsoStr,
    },
    {
      id: "pol_store_2_extension",
      storeId: "store_2",
      policyType: "HOLD_EXTENSION" as const,
      approvedText: "예약 연장은 영업 종료 30분 전까지 1회, 최대 30분 가능합니다.",
      structuredRules: JSON.stringify({
        autoApprove: true,
        maxExtensionMinutes: 30,
        maxExtensions: 1,
        mustEndBeforeClosing: true,
        closingBufferMinutes: 30,
        requiresStockRecheck: true,
      }),
      approvedBy: "user_owner_2",
      version: 1,
      effectiveAt: nowIsoStr,
    },
    {
      id: "pol_store_2_refund",
      storeId: "store_2",
      policyType: "REFUND" as const,
      approvedText: "환불·교환은 점주 확인 후 매장에서 처리합니다.",
      structuredRules: JSON.stringify({ autoApprove: false, requiresHuman: true }),
      approvedBy: "user_owner_2",
      version: 1,
      effectiveAt: nowIsoStr,
    },
    {
      id: "pol_store_3_extension",
      storeId: "store_3",
      policyType: "HOLD_EXTENSION" as const,
      approvedText: "예약 연장은 점주가 직접 확인 후 안내드립니다.",
      structuredRules: JSON.stringify({ autoApprove: false, requiresHuman: true }),
      approvedBy: "user_owner_3",
      version: 1,
      effectiveAt: nowIsoStr,
    },
    {
      id: "pol_store_3_refund",
      storeId: "store_3",
      policyType: "REFUND" as const,
      approvedText: "환불은 점주 확인 후 처리합니다.",
      structuredRules: JSON.stringify({ autoApprove: false, requiresHuman: true }),
      approvedBy: "user_owner_3",
      version: 1,
      effectiveAt: nowIsoStr,
    },

    // ── 선물 매장: hold 자동 승인 범위가 시나리오 2에서 그대로 인용됩니다 ──
    {
      id: "pol_store_4_hold_window",
      storeId: "store_4",
      policyType: "HOLD_WINDOW" as const,
      approvedText: "픽업 예약은 60분까지 자동 승인되며, 1회 최대 5개까지 잡아둘 수 있습니다.",
      structuredRules: JSON.stringify({
        autoApproveMinutes: 60,
        maxUnitsPerHold: 5,
        requiresStaffReviewBeyond: true,
      }),
      approvedBy: "user_owner_4",
      version: 1,
      effectiveAt: nowIsoStr,
    },
    {
      id: "pol_store_4_pickup",
      storeId: "store_4",
      policyType: "PICKUP" as const,
      approvedText: "성수역 4번 출구에서 도보 6분. 카운터에서 예약 코드를 말씀해 주세요.",
      structuredRules: JSON.stringify({ exit: "성수역 4번 출구", requiresCode: true }),
      approvedBy: "user_owner_4",
      version: 1,
      effectiveAt: nowIsoStr,
    },
    {
      id: "pol_store_5_hold_window",
      storeId: "store_5",
      policyType: "HOLD_WINDOW" as const,
      approvedText: "픽업 예약은 45분까지 자동 승인되며, 1회 최대 3개까지 잡아둘 수 있습니다.",
      structuredRules: JSON.stringify({
        autoApproveMinutes: 45,
        maxUnitsPerHold: 3,
        requiresStaffReviewBeyond: true,
      }),
      approvedBy: "user_owner_5",
      version: 1,
      effectiveAt: nowIsoStr,
    },
    {
      id: "pol_store_5_pickup",
      storeId: "store_5",
      policyType: "PICKUP" as const,
      approvedText:
        "성수역 3번 출구에서 도보 9분. 1층 작업실 카운터에서 예약 코드를 말씀해 주세요.",
      structuredRules: JSON.stringify({ exit: "성수역 3번 출구", requiresCode: true }),
      approvedBy: "user_owner_5",
      version: 1,
      effectiveAt: nowIsoStr,
    },
    {
      id: "pol_store_5_extension",
      storeId: "store_5",
      policyType: "HOLD_EXTENSION" as const,
      approvedText: "예약은 영업 종료 전까지 1회, 최대 45분까지 연장할 수 있습니다.",
      structuredRules: JSON.stringify({
        autoApprove: true,
        maxExtensionMinutes: 45,
        maxExtensions: 1,
        mustEndBeforeClosing: true,
        requiresStockRecheck: true,
      }),
      approvedBy: "user_owner_5",
      version: 1,
      effectiveAt: nowIsoStr,
    },
    {
      id: "pol_store_6_hold_window",
      storeId: "store_6",
      policyType: "HOLD_WINDOW" as const,
      approvedText: "픽업 예약은 30분까지 자동 승인되며, 1회 최대 2개까지 잡아둘 수 있습니다.",
      structuredRules: JSON.stringify({
        autoApproveMinutes: 30,
        maxUnitsPerHold: 2,
        requiresStaffReviewBeyond: true,
      }),
      approvedBy: "user_owner_6",
      version: 1,
      effectiveAt: nowIsoStr,
    },
    {
      id: "pol_store_6_pickup",
      storeId: "store_6",
      policyType: "PICKUP" as const,
      approvedText: "서울숲역 3번 출구에서 도보 5분. 2층 매장 카운터에서 확인해 드립니다.",
      structuredRules: JSON.stringify({ exit: "서울숲역 3번 출구", requiresCode: true }),
      approvedBy: "user_owner_6",
      version: 1,
      effectiveAt: nowIsoStr,
    },
  ];
}

async function main() {
  const result = await seed();
  console.log("✔ seeded at", result.seededAt);
  console.table(result.counts);
}

// Only run when invoked directly (`npm run db:seed`), not when imported by the API.
const invokedDirectly =
  process.argv[1]?.includes("seed.ts") || process.argv[1]?.includes("seed.js");
if (invokedDirectly) {
  main().catch((error) => {
    console.error("seed failed:", error);
    process.exit(1);
  });
}
