/**
 * The 22 pussy888 games the member site's lobby launched with, with their descriptions in Thai and
 * translations. Their covers are bundled with the member site under /games (the back office keeps
 * copies in public/static/games for its previews). Migration 16 writes them once; staff manage the list on /lobby from then on.
 */
export const LOBBY_SEED: ReadonlyArray<{
  name: string;
  category: "hot" | "new" | "jackpot";
  image: string;
  hue: number;
  blurb: string;
  i18n: Record<string, { blurb: string }>;
  sort: number;
}> = [
  {
    name: "Buffalo Blitz",
    category: "hot",
    image: "/games/buffalo-blitz.webp",
    hue: 45,
    blurb: "ฝูงควายป่าวิ่งทะลุทุ่งหญ้ากลางพายุสายฟ้า",
    i18n: {
      en: {
        blurb: "A buffalo herd stampedes across the plains through a lightning storm",
      },
      lo: {
        blurb: "ຝູງຄວາຍປ່າແລ່ນຂ້າມທົ່ງຫຍ້າ ທ່າມກາງພາຍຸຟ້າຜ່າ",
      },
      km: {
        blurb: "ហ្វូងក្របីព្រៃរត់កាត់វាលស្មៅ កណ្តាលព្យុះផ្គររន្ទះ",
      },
    },
    sort: 1,
  },
  {
    name: "Jin Qian Wa",
    category: "hot",
    image: "/games/jin-qian-wa.webp",
    hue: 145,
    blurb: "คางคกทองคาบเหรียญเรียกทรัพย์ ท่ามกลางกองทองและน้ำตก",
    i18n: {
      en: {
        blurb: "The golden money toad holds a lucky coin amid piles of gold and waterfalls",
      },
      lo: {
        blurb: "ຄັນຄາກຄຳຄາບຫຼຽນເອີ້ນຊັບ ທ່າມກາງກອງຄຳ ແລະ ນ້ຳຕົກ",
      },
      km: {
        blurb: "កង្កែបមាសពាំកាក់នាំលាភ ក្នុងចំណោមគំនរមាស និងទឹកជ្រោះ",
      },
    },
    sort: 2,
  },
  {
    name: "Archer",
    category: "hot",
    image: "/games/archer.webp",
    hue: 60,
    blurb: "นักธนูแห่งป่าใหญ่ เล็งเป้ายามตะวันลับฟ้า",
    i18n: {
      en: {
        blurb: "A forest archer takes aim at sunset",
      },
      lo: {
        blurb: "ນັກທະນູແຫ່ງປ່າໃຫຍ່ ເລັງເປົ້າຍາມຕາເວັນຕົກດິນ",
      },
      km: {
        blurb: "អ្នកបាញ់ធ្នូនៃព្រៃធំ តម្រង់គោលដៅពេលថ្ងៃលិច",
      },
    },
    sort: 3,
  },
  {
    name: "White King",
    category: "hot",
    image: "/games/white-king.webp",
    hue: 25,
    blurb: "ราชสีห์ขาวสวมมงกุฎ ผู้ครองอาณาจักรทองคำ",
    i18n: {
      en: {
        blurb: "A crowned white lion rules a kingdom of gold",
      },
      lo: {
        blurb: "ລາຊະສີຂາວສວມມົງກຸດ ຜູ້ຄອງອານາຈັກທອງຄຳ",
      },
      km: {
        blurb: "សិង្ហសពាក់មកុដ អ្នកគ្រប់គ្រងនគរមាស",
      },
    },
    sort: 4,
  },
  {
    name: "Roaring Wilds",
    category: "hot",
    image: "/games/roaring-wilds.webp",
    hue: 270,
    blurb: "หมีกริซลี่คำรามใต้แสงจันทร์ กลางป่าสนบนภูเขา",
    i18n: {
      en: {
        blurb: "A grizzly roars under the moon in a mountain pine forest",
      },
      lo: {
        blurb: "ໝີກຣິສລີ່ຮ້ອງຄຳຮາມໃຕ້ແສງເດືອນ ກາງປ່າແປກເທິງພູ",
      },
      km: {
        blurb: "ខ្លាឃ្មុំក្រិសលីគ្រហឹមក្រោមពន្លឺព្រះចន្ទ ក្នុងព្រៃស្រល់លើភ្នំ",
      },
    },
    sort: 5,
  },
  {
    name: "Fortune Lions",
    category: "hot",
    image: "/games/fortune-lions.webp",
    hue: 30,
    blurb: "สิงโตหินเฝ้าวังทอง กับหีบสมบัติล้นเหรียญ",
    i18n: {
      en: {
        blurb: "Stone guardian lions watch over a golden palace and a chest overflowing with coins",
      },
      lo: {
        blurb: "ສິງໂຕຫີນເຝົ້າວັງຄຳ ກັບຫີບສົມບັດລົ້ນຫຼຽນ",
      },
      km: {
        blurb: "សិង្ហថ្មយាមវាំងមាស ជាមួយហិបកំណប់ពេញដោយកាក់",
      },
    },
    sort: 6,
  },
  {
    name: "Gaelic Luck",
    category: "hot",
    image: "/games/gaelic-luck.webp",
    hue: 300,
    blurb: "หม้อทองปลายสายรุ้ง กับใบโคลเวอร์นำโชค",
    i18n: {
      en: {
        blurb: "A pot of gold at the rainbow's end, with lucky clovers",
      },
      lo: {
        blurb: "ໝໍ້ຄຳປາຍສາຍຮຸ້ງ ກັບໃບໂຄລເວີນຳໂຊກ",
      },
      km: {
        blurb: "ឆ្នាំងមាសនៅចុងឥន្ទធនូ ជាមួយស្លឹកក្លូវើនាំសំណាង",
      },
    },
    sort: 7,
  },
  {
    name: "Halloween Party",
    category: "hot",
    image: "/games/halloween-party.webp",
    hue: 295,
    blurb: "ปาร์ตี้ฟักทองยักษ์ ผีน้อย และปราสาทใต้จันทร์เต็มดวง",
    i18n: {
      en: {
        blurb: "Giant pumpkins, little ghosts and a castle under the full moon",
      },
      lo: {
        blurb: "ປາຕີ້ໝາກອຶຍັກ ຜີນ້ອຍ ແລະ ປາສາດໃຕ້ເດືອນເພັງ",
      },
      km: {
        blurb: "ពិធីជប់លៀងល្ពៅយក្ស ខ្មោចតូចៗ និងប្រាសាទក្រោមព្រះចន្ទពេញវង់",
      },
    },
    sort: 8,
  },
  {
    name: "Neptune Treasure",
    category: "hot",
    image: "/games/neptune-treasure.webp",
    hue: 235,
    blurb: "เทพแห่งท้องทะเลกับหีบสมบัติใต้มหาสมุทร",
    i18n: {
      en: {
        blurb: "The god of the sea and his treasure chest beneath the ocean",
      },
      lo: {
        blurb: "ເທບແຫ່ງທ້ອງທະເລ ກັບຫີບສົມບັດໃຕ້ມະຫາສະໝຸດ",
      },
      km: {
        blurb: "ទេពនៃសមុទ្រ ជាមួយហិបកំណប់ក្រោមមហាសមុទ្រ",
      },
    },
    sort: 9,
  },
  {
    name: "Seaworld",
    category: "new",
    image: "/games/seaworld.webp",
    hue: 230,
    blurb: "หีบสมบัติในหอยยักษ์ใต้ท้องทะเล ท่ามกลางปะการังและเต่าทะเล",
    i18n: {
      en: {
        blurb: "A treasure chest in a giant clam on the seabed, among coral and sea turtles",
      },
      lo: {
        blurb: "ຫີບສົມບັດໃນຫອຍຍັກໃຕ້ທ້ອງທະເລ ທ່າມກາງປະກາລັງ ແລະ ເຕົ່າທະເລ",
      },
      km: {
        blurb: "ហិបកំណប់ក្នុងគ្រុំយក្សនៅបាតសមុទ្រ ក្នុងចំណោមផ្កាថ្មសមុទ្រ និងអណ្តើកសមុទ្រ",
      },
    },
    sort: 1,
  },
  {
    name: "Desert Treasure",
    category: "new",
    image: "/games/desert-treasure.webp",
    hue: 70,
    blurb: "สมบัติกลางทะเลทราย กับอูฐ ตะเกียงวิเศษ และโอเอซิส",
    i18n: {
      en: {
        blurb: "Desert treasure with camels, a magic lamp and an oasis",
      },
      lo: {
        blurb: "ສົມບັດກາງທະເລຊາຍ ກັບອູດ ຕະກຽງວິເສດ ແລະ ໂອເອຊິສ",
      },
      km: {
        blurb: "កំណប់កណ្តាលវាលខ្សាច់ ជាមួយអូដ្ឋ ចង្កៀងវិសេស និងអូអាស៊ីស",
      },
    },
    sort: 2,
  },
  {
    name: "Green Light",
    category: "new",
    image: "/games/green-light.webp",
    hue: 145,
    blurb: "ไฟเขียวเมื่อไหร่ ซิ่งเต็มสปีดกลางเมืองยามค่ำคืน",
    i18n: {
      en: {
        blurb: "When the light turns green, race flat out through the city at night",
      },
      lo: {
        blurb: "ໄຟຂຽວເມື່ອໃດ ຊິ່ງເຕັມສະປີດກາງເມືອງຍາມຄ່ຳຄືນ",
      },
      km: {
        blurb: "ពេលភ្លើងបៃតង បើកបរល្បឿនពេញកណ្តាលទីក្រុងពេលយប់",
      },
    },
    sort: 3,
  },
  {
    name: "Yun Cong Long",
    category: "new",
    image: "/games/yun-cong-long.webp",
    hue: 25,
    blurb: "มังกรทองทะยานเหนือเมฆ ท่ามกลางโคมแดงและวังจีน",
    i18n: {
      en: {
        blurb: "A golden dragon soars above the clouds among red lanterns and Chinese palaces",
      },
      lo: {
        blurb: "ມັງກອນຄຳທະຍານເໜືອເມກ ທ່າມກາງໂຄມແດງ ແລະ ວັງຈີນ",
      },
      km: {
        blurb: "នាគមាសហោះខ្ពស់លើពពក ក្នុងចំណោមគោមក្រហម និងវាំងចិន",
      },
    },
    sort: 4,
  },
  {
    name: "Phoenix Rebirth",
    category: "new",
    image: "/games/phoenix-rebirth.webp",
    hue: 255,
    blurb: "หงส์ฟ้าคืนชีพใต้แสงจันทร์ ริมสระบัวและซากุระ",
    i18n: {
      en: {
        blurb: "A blue phoenix rises again under the moon, by a lotus pond and cherry blossoms",
      },
      lo: {
        blurb: "ຫົງຟ້າຄືນຊີບໃຕ້ແສງເດືອນ ລິມສະບົວ ແລະ ດອກຊາກຸຣະ",
      },
      km: {
        blurb: "ហង្សខៀវរស់ឡើងវិញក្រោមពន្លឺព្រះចន្ទ ក្បែរស្រះឈូក និងផ្កាសាគូរ៉ា",
      },
    },
    sort: 5,
  },
  {
    name: "Cat Queen",
    category: "new",
    image: "/games/cat-queen.webp",
    hue: 75,
    blurb: "ราชินีอียิปต์กับแมวศักดิ์สิทธิ์ เฝ้ากองทองหน้าพีระมิด",
    i18n: {
      en: {
        blurb: "An Egyptian queen and her sacred cats guard gold before the pyramids",
      },
      lo: {
        blurb: "ລາຊີນີອີຢິບ ກັບແມວສັກສິດ ເຝົ້າກອງຄຳໜ້າພີລະມິດ",
      },
      km: {
        blurb: "ម្ចាស់ក្សត្រីអេហ្ស៊ីប និងឆ្មាស័ក្តិសិទ្ធិ យាមគំនរមាសមុខពីរ៉ាមីត",
      },
    },
    sort: 6,
  },
  {
    name: "Dragon Gold",
    category: "jackpot",
    image: "/games/dragon-gold.webp",
    hue: 30,
    blurb: "มังกรทอง ไวลด์ขยายเต็มรีล",
    i18n: {
      en: {
        blurb: "Golden dragon wilds expand to fill the reel",
      },
      lo: {
        blurb: "ມັງກອນຄຳ ໄວລ໌ຂະຫຍາຍເຕັມລີລ",
      },
      km: {
        blurb: "នាគមាស វ៉ាយល៍ពង្រីកពេញរីល",
      },
    },
    sort: 1,
  },
  {
    name: "Arctic Treasure",
    category: "jackpot",
    image: "/games/arctic-treasure.webp",
    hue: 240,
    blurb: "ราชินีน้ำแข็งแห่งวังคริสตัล ใต้แสงเหนือขั้วโลก",
    i18n: {
      en: {
        blurb: "The ice queen of the crystal palace, under the northern lights",
      },
      lo: {
        blurb: "ລາຊີນີນ້ຳກ້ອນແຫ່ງວັງຄຣິສຕັນ ໃຕ້ແສງເໜືອຂົ້ວໂລກ",
      },
      km: {
        blurb: "ម្ចាស់ក្សត្រីទឹកកកនៃវាំងគ្រីស្តាល់ ក្រោមពន្លឺខាងជើង",
      },
    },
    sort: 2,
  },
  {
    name: "Cherry Love",
    category: "jackpot",
    image: "/games/cherry-love.webp",
    hue: 355,
    blurb: "เชอร์รี่หวานกับหัวใจนีออน ในคืนสีชมพู",
    i18n: {
      en: {
        blurb: "Sweet cherries and neon hearts on a pink night",
      },
      lo: {
        blurb: "ໝາກເຊີຣີຫວານ ກັບຫົວໃຈນີອອນ ໃນຄືນສີບົວ",
      },
      km: {
        blurb: "ផ្លែឆឺរីផ្អែម ជាមួយបេះដូងនីអុង ក្នុងរាត្រីពណ៌ផ្កាឈូក",
      },
    },
    sort: 3,
  },
  {
    name: "Golden Lotus",
    category: "jackpot",
    image: "/games/golden-lotus.webp",
    hue: 340,
    blurb: "สาวงามถือพัดใต้จันทร์เต็มดวง ริมสระบัวทอง",
    i18n: {
      en: {
        blurb: "A beauty with a fan under the full moon, by a golden lotus pond",
      },
      lo: {
        blurb: "ສາວງາມຖືພັດໃຕ້ເດືອນເພັງ ລິມສະບົວຄຳ",
      },
      km: {
        blurb: "នារីស្រស់ស្អាតកាន់ផ្លិតក្រោមព្រះចន្ទពេញវង់ ក្បែរស្រះឈូកមាស",
      },
    },
    sort: 4,
  },
  {
    name: "Cookie Pop",
    category: "jackpot",
    image: "/games/cookie-pop.webp",
    hue: 300,
    blurb: "ขนม ลูกอม และน้ำอัดลม ป๊อปออกมาเป็นเหรียญทอง",
    i18n: {
      en: {
        blurb: "Snacks, candy and soda pop into gold coins",
      },
      lo: {
        blurb: "ເຂົ້າໜົມ ເຂົ້າໜົມອົມ ແລະ ນ້ຳອັດລົມ ປັອບອອກມາເປັນຫຼຽນຄຳ",
      },
      km: {
        blurb: "នំ ស្ករគ្រាប់ និងភេសជ្ជៈកំប៉ុង ផ្ទុះចេញជាកាក់មាស",
      },
    },
    sort: 5,
  },
  {
    name: "God of Wealth",
    category: "jackpot",
    image: "/games/god-of-wealth.webp",
    hue: 35,
    blurb: "เทพเจ้าแห่งโชคลาภ ลุ้นแจ็คพอตสะสม",
    i18n: {
      en: {
        blurb: "The god of fortune, with a progressive jackpot to chase",
      },
      lo: {
        blurb: "ເທບເຈົ້າແຫ່ງໂຊກລາບ ລຸ້ນແຈັກພອດສະສົມ",
      },
      km: {
        blurb: "ទេពនៃទ្រព្យសម្បត្តិ ប្រជែងជែកផតសន្សំ",
      },
    },
    sort: 6,
  },
  {
    name: "Fortune",
    category: "jackpot",
    image: "/games/fortune.webp",
    hue: 30,
    blurb: "ประตูห้าพรเปิดรับทรัพย์ อ่างทองล้นเหรียญ",
    i18n: {
      en: {
        blurb: "The Gate of Five Blessings opens on a golden bowl overflowing with coins",
      },
      lo: {
        blurb: "ປະຕູຫ້າພອນເປີດຮັບຊັບ ອ່າງຄຳລົ້ນຫຼຽນ",
      },
      km: {
        blurb: "ទ្វារពរទាំងប្រាំបើកទទួលទ្រព្យ អាងមាសពេញដោយកាក់",
      },
    },
    sort: 7,
  },
];
