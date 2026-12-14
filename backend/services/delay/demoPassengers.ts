import { createHash, randomInt } from 'node:crypto';

const pick = <T>(a: readonly T[]): T => a[randomInt(a.length)]!;
const SURNAMES = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Huỳnh', 'Phan', 'Vũ', 'Đặng', 'Bùi', 'Đỗ', 'Ngô', 'Dương', 'Lý'];
const MALE = ['Văn Anh', 'Minh Quân', 'Quốc Bảo', 'Đức Huy', 'Hữu Nghĩa', 'Thành Long', 'Gia Hưng', 'Tuấn Kiệt', 'Văn Hải', 'Công Danh'];
const FEMALE = ['Thị Lan', 'Ngọc Mai', 'Thu Hà', 'Phương Thảo', 'Thị Hoa', 'Khánh Linh', 'Bích Ngọc', 'Thùy Dung', 'Hồng Nhung', 'Mỹ Linh'];
const PNR_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const citizenId = () => '999' + randomInt(100_000_000, 1_000_000_000);

/**
 * Bổ sung định danh cho hành khách demo được tạo từ các phiên bản cũ.
 * Kết quả ổn định theo id để chạy seed/backfill nhiều lần không đổi dữ liệu.
 */
export function legacySimulatedIdentity(fullName: string, age: number, stableKey: string): Pick<SimulatedPassenger, 'gender' | 'citizenId'> {
  const femaleName = FEMALE.some((given) => fullName.endsWith(` ${given}`));
  const maleName = MALE.some((given) => fullName.endsWith(` ${given}`));
  const hash = createHash('sha256').update(stableKey).digest('hex');
  const gender: 'MALE' | 'FEMALE' = femaleName ? 'FEMALE' : maleName ? 'MALE' : parseInt(hash.slice(0, 2), 16) % 2 ? 'FEMALE' : 'MALE';
  const suffix = String(parseInt(hash.slice(2, 10), 16) % 1_000_000_000).padStart(9, '0');
  return { gender, ...(age >= 18 ? { citizenId: `999${suffix}` } : {}) };
}

const ascii = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z]+/g, '.');
const phone = () => `${pick(['090', '091', '093', '097', '098'])}${randomInt(1_000_000, 9_999_999)}`;

export type SimulatedPassenger = {
  pnr: string;
  fullName: string;
  age: number;
  isRepresentative: boolean;
  gender: 'MALE' | 'FEMALE';
  citizenId?: string;
  email?: string;
  phone?: string;
  specialNeeds?: string[];
};

export function randomPnrFactory(): () => string {
  const used = new Set<string>();
  return () => {
    for (;;) {
      const pnr = Array.from({ length: 6 }, () => PNR_CHARS[randomInt(PNR_CHARS.length)]).join('');
      if (!used.has(pnr)) {
        used.add(pnr);
        return pnr;
      }
    }
  };
}

/** Sinh danh sách hành khách mô phỏng dùng chung cho các luồng demo delay. */
export function buildSimulatedPassengers(newPnr: () => string): SimulatedPassenger[] {
  const names = new Set<string>();
  const name = (surname: string, female: boolean) => {
    for (;;) {
      const n = `${surname} ${pick(female ? FEMALE : MALE)}`;
      if (!names.has(n.toLowerCase())) {
        names.add(n.toLowerCase());
        return n;
      }
    }
  };
  const out: SimulatedPassenger[] = [];
  const party = (ages: number[], o: { contact?: 'both' | 'email' | 'phone' | 'none'; needs?: string[] } = {}) => {
    const pnr = newPnr();
    const surname = pick(SURNAMES);
    const contact = o.contact ?? 'both';
    ages.forEach((age, i) => {
      const female = randomInt(2) === 1;
      const fullName = name(pick(i < 2 || age >= 12 ? [surname, surname, pick(SURNAMES)] : [surname]), female);
      const rep = i === 0;
      const p: SimulatedPassenger = { pnr, fullName, age, isRepresentative: rep, gender: female ? 'FEMALE' : 'MALE' };
      if (age >= 18) p.citizenId = citizenId();
      if (rep && (contact === 'both' || contact === 'email')) p.email = `${ascii(fullName)}${randomInt(10, 99)}@example.com`;
      if (rep && (contact === 'both' || contact === 'phone')) p.phone = phone();
      if (rep && o.needs) p.specialNeeds = o.needs;
      out.push(p);
    });
  };
  party([38, 36, 9, 5, 1]);
  party([41, 7, 1]);
  party([45, 43, 10, 3]);
  party([29, 31, 27, 33, 30]);
  party([52, 50, 24]);
  party([67, 64], { needs: ['WHEELCHAIR'] });
  const solos = randomInt(6, 9);
  for (let i = 0; i < solos; i++) party([randomInt(18, 70)], { contact: i === 0 ? 'none' : i === 1 ? 'email' : i === 2 ? 'phone' : 'both' });
  for (const pax of out) if (pax.age >= 18 && !pax.phone) pax.phone = phone();
  return out;
}
