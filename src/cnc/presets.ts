import { DemoPreset, StockMaterial, ToolOffset, WorkOffset } from './types';

export const STOCK_MATERIALS: Record<string, StockMaterial> = {
  al6061: {
    id: 'al6061',
    name: 'Nhôm 6061-T6',
    color: 0xbcc3cc,
    roughness: 0.42,
    metalness: 0.88,
    cutColor: 0xe6edf4,
    cutRoughness: 0.14,
    cutVc: 220,
  },
  c45: {
    id: 'c45',
    name: 'Thép C45',
    color: 0x626973,
    roughness: 0.62,
    metalness: 0.78,
    cutColor: 0xcbd3dc,
    cutRoughness: 0.22,
    cutVc: 160,
  },
  inox304: {
    id: 'inox304',
    name: 'Inox SUS304',
    color: 0x9aa2ab,
    roughness: 0.48,
    metalness: 0.9,
    cutColor: 0xdde3ea,
    cutRoughness: 0.16,
    cutVc: 120,
  },
  brass: {
    id: 'brass',
    name: 'Đồng thau C360',
    color: 0xc49a45,
    roughness: 0.45,
    metalness: 0.88,
    cutColor: 0xf2cd6d,
    cutRoughness: 0.18,
    cutVc: 200,
  },
};

export const DEFAULT_TOOLS: ToolOffset[] = [
  {
    id: 1,
    name: 'T01 — Dao tiện thô ngoài CNMG 120408',
    kind: 'rough_od',
    geomX: 0,
    geomZ: 0,
    geomY: 0,
    geomB: 0,
    wearX: 0,
    wearZ: 0,
    noseR: 0.8,
    tipDir: 3,
    insertColor: 0xd4a428,
    width: 12,
  },
  {
    id: 2,
    name: 'T02 — Dao tiện tinh DNMG 150404',
    kind: 'finish_od',
    geomX: 0,
    geomZ: 0,
    geomY: 0,
    geomB: 0,
    wearX: -0.01,
    wearZ: 0,
    noseR: 0.4,
    tipDir: 3,
    insertColor: 0xe6be35,
    width: 10,
  },
  {
    id: 3,
    name: 'T03 — Dao cắt rãnh 3.0mm MGMN',
    kind: 'groove',
    geomX: 0,
    geomZ: 0,
    geomY: 0,
    geomB: 0,
    wearX: 0,
    wearZ: 0,
    noseR: 0.2,
    tipDir: 3,
    insertColor: 0x3b3f46,
    width: 3.0,
  },
  {
    id: 4,
    name: 'T04 — Dao tiện ren ngoài 60° ER16',
    kind: 'thread',
    geomX: 0,
    geomZ: 0,
    geomY: 0,
    geomB: 0,
    wearX: 0,
    wearZ: 0,
    noseR: 0.1,
    tipDir: 8,
    insertColor: 0xd9a838,
    width: 4.0,
  },
  {
    id: 5,
    name: 'T05 — Dao phay ngón chủ động Ø10 (Trục Y/C/B)',
    kind: 'live_endmill',
    geomX: 0,
    geomZ: 0,
    geomY: 0,
    geomB: 0,
    wearX: 0,
    wearZ: 0,
    noseR: 0,
    tipDir: 0,
    insertColor: 0x6b7280,
    width: 10.0,
  },
  {
    id: 6,
    name: 'T06 — Mũi khoan chủ động Ø8 (Góc nghiêng B)',
    kind: 'live_drill',
    geomX: 0,
    geomZ: 0,
    geomY: 0,
    geomB: 0,
    wearX: 0,
    wearZ: 0,
    noseR: 0,
    tipDir: 7,
    insertColor: 0x9ca3af,
    width: 8.0,
  },
  {
    id: 7,
    name: 'T07 — Dao móc lỗ trong S16-SCLCR',
    kind: 'boring',
    geomX: 0,
    geomZ: 0,
    geomY: 0,
    geomB: 0,
    wearX: 0,
    wearZ: 0,
    noseR: 0.4,
    tipDir: 2,
    insertColor: 0xc99c2a,
    width: 10,
  },
  {
    id: 8,
    name: 'T08 — Mũi khoan tâm Ø12 HSS',
    kind: 'drill',
    geomX: 0,
    geomZ: 0,
    geomY: 0,
    geomB: 0,
    wearX: 0,
    wearZ: 0,
    noseR: 0,
    tipDir: 7,
    insertColor: 0xb0b8c2,
    width: 12,
  },
];

export const DEFAULT_WORK_OFFSETS: WorkOffset[] = [
  { code: 'G54', x: 0, y: 0, z: 0, b: 0, c: 0 },
  { code: 'G55', x: 0, y: 0, z: -15, b: 0, c: 0 },
  { code: 'G56', x: 0, y: 0, z: -30, b: 0, c: 0 },
];

export const DEMO_PRESETS: DemoPreset[] = [
  {
    id: 'stepped-shaft',
    name: 'Trục bậc & Côn (Tiện chuẩn)',
    shortDesc: 'Tiện mặt đầu, tiện thô bậc, vát côn và cắt rãnh thoát dao',
    stock: { diameter: 72, length: 155, materialId: 'al6061' },
    gcode: `O0101 (TRUC BAC VA CON - DMTG VSL 500x1000)
G21 G40 G90 G97 G54
T0101 (DAO TIEN THO NGOAI CNMG)
M03 S1200 M08
G00 X78 Z2
(--- TIEN MAT DAU ---)
G00 Z0
G01 X-2 F0.25
G00 X76 Z3
(--- TIEN THO BAC 1 & BAC 2 ---)
G01 X66 Z2 F0.35
G01 Z-120 F0.32
G00 X70 Z2
G01 X60
G01 Z-115
G00 X64 Z2
G01 X54
G01 Z-85
G00 X58 Z2
G01 X48
G01 Z-82
G00 X52 Z2
G01 X42
G01 Z-46
G00 X46 Z2
G01 X36
G01 Z-44
G00 X40 Z2
(--- TIEN TINH BIEN DANG ---)
T0202 (DAO TIEN TINH DNMG)
M03 S1800
G00 X30 Z2
G01 X32 Z0 F0.18
G01 X36 Z-2
G01 Z-42
G01 X48 Z-56 (VAT CON)
G01 Z-82
G01 X52 Z-84
G01 X60
G01 Z-118
G01 X74 Z-126
G00 X95 Z35
(--- CAT RANH THOAT DAO ---)
T0303 (DAO RANH 3MM)
M03 S950
G00 X52 Z-42
G01 X30 F0.10
G04 P300
G00 X52
G00 X66 Z-82
G01 X42 F0.10
G00 X95 Z45
M09 M05
G28 U0 W0
M30`,
  },
  {
    id: 'flange-5axis',
    name: 'Mặt bích + Phay lục giác 5 trục',
    shortDesc: 'Tiện ngoài kết hợp trục C/Y phay 6 mặt và khoan nghiêng B=30°',
    stock: { diameter: 78, length: 145, materialId: 'c45' },
    gcode: `O0205 (MAT BICH 5 TRUC - X Y Z B C)
G21 G40 G90 G97 G54
T0101 (DAO TIEN THO NGOAI)
M03 S1050 M08
G00 X84 Z2
G01 X72 F0.32
G01 Z-110
G00 X76 Z2
G01 X62
G01 Z-75
G00 X66 Z2
G01 X52
G01 Z-72
G00 X56 Z2
G01 X44
G01 Z-38
G00 X95 Z25
T0202 (TIEN TINH)
M03 S1500
G00 X40 Z2
G01 X44 Z-2 F0.16
G01 Z-72
G01 X72
G01 Z-110
G00 X100 Z40
M05 (DUNG TRUC CHINH - CHUYEN PHAY C)
(--- PHAY 6 MAT LUC GIAC TRUC Y/C ---)
T0505 (DAO PHAY NGON CHU DONG D10)
M13 S2400 B0
G00 X52 Y-18 Z-22 C0
G01 Y18 F0.25
G00 X58 C60
G01 X52 Y-18
G01 Y18
G00 X58 C120
G01 X52 Y-18
G01 Y18
G00 X58 C180
G01 X52 Y-18
G01 Y18
G00 X58 C240
G01 X52 Y-18
G01 Y18
G00 X58 C300
G01 X52 Y-18
G01 Y18
G00 X98 Y0 Z30
(--- KHOAN NGHIENG 5 TRUC B=30 DO ---)
T0606 (MUI KHOAN CHU DONG D8)
M13 S1800 B30
G00 X74 Z-86 C0
G01 X52 Z-96 F0.18
G00 X78 Z-84 C120
G01 X52 Z-96 F0.18
G00 X78 Z-84 C240
G01 X52 Z-96 F0.18
G00 X110 Z55 B0 C0
M15 M09
M30`,
  },
  {
    id: 'thread-m42',
    name: 'Tiện ren M42×2.0 & Rãnh thoát',
    shortDesc: 'Tiện trục Ø42, cắt rãnh thoát ren và chu trình tiện ren nhiều lát',
    stock: { diameter: 60, length: 140, materialId: 'brass' },
    gcode: `O0312 (TIEN REN NGOAI M42x2.0)
G21 G40 G90 G97 G54
T0101 (DAO TIEN THO)
M03 S1400 M08
G00 X64 Z2
G01 X52 F0.30
G01 Z-108
G00 X56 Z2
G01 X46
G01 Z-58
G00 X50 Z2
G01 X42
G01 Z-56
G00 X90 Z20
T0202 (TIEN TINH)
M03 S2000
G00 X36 Z2
G01 X42 Z-2 F0.15
G01 Z-56
G01 X52
G01 Z-108
G00 X92 Z28
T0303 (CAT RANH THOAT REN)
M03 S900
G00 X48 Z-54
G01 X37 F0.09
G04 P250
G00 X48
G00 X90 Z30
(--- TIEN REN NGOAI M42x2.0 ---)
T0404 (DAO TIEN REN 60 DO)
M03 S750
G00 X45 Z4
G76 P020060 Q100 R0.05
G76 X39.4 Z-52 P1300 Q350 F2.0
G00 X100 Z45
M09 M05
G28 U0 W0
M30`,
  },
];
