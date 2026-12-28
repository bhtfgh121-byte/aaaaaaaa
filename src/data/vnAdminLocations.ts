export interface VnDistrict {
  name: string;
  wards: string[];
}

export interface VnProvince {
  name: string;
  shortName: string;
  region: 'Miền Bắc' | 'Miền Trung' | 'Miền Nam';
  lat: number;
  lng: number;
  districts: VnDistrict[];
}

export const VN_PROVINCES: VnProvince[] = [
  {
    name: 'TP. Hồ Chí Minh',
    shortName: 'TP.HCM',
    region: 'Miền Nam',
    lat: 10.7769,
    lng: 106.7009,
    districts: [
      {
        name: 'TP. Thủ Đức',
        wards: ['Phường Thủ Thiêm', 'Phường An Phú', 'Phường Thảo Điền', 'Phường Bình An', 'Phường Hiệp Phú', 'Phường Long Thạnh Mỹ', 'Phường Long Bình', 'Phường Linh Trung', 'Phường Trường Thọ'],
      },
      {
        name: 'Quận 1',
        wards: ['Phường Bến Nghé', 'Phường Bến Thành', 'Phường Đa Kao', 'Phường Nguyễn Thái Bình', 'Phường Cô Giang', 'Phường Tân Định'],
      },
      {
        name: 'Quận 3',
        wards: ['Phường Võ Thị Sáu', 'Phường 1', 'Phường 2', 'Phường 5', 'Phường 9', 'Phường 11'],
      },
      {
        name: 'Quận 7',
        wards: ['Phường Tân Phú', 'Phường Tân Phong', 'Phường Phú Mỹ', 'Phường Tân Kiểng', 'Phường Bình Thuận', 'Phường Phú Thuận'],
      },
      {
        name: 'Quận Bình Thạnh',
        wards: ['Phường 22', 'Phường 19', 'Phường 25', 'Phường 12', 'Phường 28', 'Phường 11'],
      },
      {
        name: 'Huyện Bình Chánh',
        wards: ['Xã Bình Hưng', 'Xã Phong Phú', 'Xã Vĩnh Lộc A', 'Xã Vĩnh Lộc B', 'Thị trấn Tân Túc', 'Xã Hưng Long'],
      },
      {
        name: 'Huyện Nhà Bè',
        wards: ['Xã Phước Kiển', 'Xã Nhơn Đức', 'Xã Long Thới', 'Xã Hiệp Phước', 'Thị trấn Nhà Bè'],
      },
      {
        name: 'Huyện Củ Chi',
        wards: ['Thị trấn Củ Chi', 'Xã Tân Phú Trung', 'Xã Phước Vĩnh An', 'Xã Tân Thông Hội', 'Xã Bình Mỹ'],
      },
    ],
  },
  {
    name: 'TP. Hà Nội',
    shortName: 'Hà Nội',
    region: 'Miền Bắc',
    lat: 21.0285,
    lng: 105.8542,
    districts: [
      {
        name: 'Quận Nam Từ Liêm',
        wards: ['Phường Mỹ Đình 1', 'Phường Mỹ Đình 2', 'Phường Mễ Trì', 'Phường Tây Mỗ', 'Phường Đại Mỗ', 'Phường Phú Đô'],
      },
      {
        name: 'Quận Cầu Giấy',
        wards: ['Phường Dịch Vọng', 'Phường Dịch Vọng Hậu', 'Phường Trung Hòa', 'Phường Yên Hòa', 'Phường Nghĩa Đô'],
      },
      {
        name: 'Quận Tây Hồ',
        wards: ['Phường Xuân La', 'Phường Phú Thượng', 'Phường Quảng An', 'Phường Nhật Tân', 'Phường Thụy Khuê'],
      },
      {
        name: 'Quận Hoàng Mai',
        wards: ['Phường Hoàng Liệt', 'Phường Đại Kim', 'Phường Yên Sở', 'Phường Định Công', 'Phường Mai Động'],
      },
      {
        name: 'Quận Long Biên',
        wards: ['Phường Việt Hưng', 'Phường Phúc Đồng', 'Phường Thạch Bàn', 'Phường Ngọc Lâm', 'Phường Thượng Thanh'],
      },
      {
        name: 'Quận Hà Đông',
        wards: ['Phường Mộ Lao', 'Phường Dương Nội', 'Phường Phú La', 'Phường Văn Quán', 'Phường Kiến Hưng'],
      },
      {
        name: 'Huyện Gia Lâm',
        wards: ['Thị trấn Trâu Quỳ', 'Xã Đa Tốn', 'Xã Kiêu Kỵ', 'Xã Dương Xá', 'Xã Ninh Hiệp'],
      },
      {
        name: 'Huyện Đông Anh',
        wards: ['Thị trấn Đông Anh', 'Xã Vĩnh Ngọc', 'Xã Hải Bối', 'Xã Xuân Canh', 'Xã Đông Hội'],
      },
    ],
  },
  {
    name: 'TP. Đà Nẵng',
    shortName: 'Đà Nẵng',
    region: 'Miền Trung',
    lat: 16.0544,
    lng: 108.2022,
    districts: [
      {
        name: 'Quận Hải Châu',
        wards: ['Phường Thạch Thang', 'Phường Hải Châu I', 'Phường Hòa Thuận Đông', 'Phường Hòa Cường Bắc', 'Phường Bình Hiên'],
      },
      {
        name: 'Quận Sơn Trà',
        wards: ['Phường An Hải Bắc', 'Phường An Hải Tây', 'Phường Phước Mỹ', 'Phường Mân Thái', 'Phường Nại Hiên Đông'],
      },
      {
        name: 'Quận Ngũ Hành Sơn',
        wards: ['Phường Mỹ An', 'Phường Khuê Mỹ', 'Phường Hòa Hải', 'Phường Hòa Quý'],
      },
      {
        name: 'Quận Liên Chiểu',
        wards: ['Phường Hòa Minh', 'Phường Hòa Khánh Bắc', 'Phường Hòa Hiệp Nam', 'Phường Hòa Hiệp Bắc'],
      },
      {
        name: 'Huyện Hòa Vang',
        wards: ['Xã Hòa Châu', 'Xã Hòa Tiến', 'Xã Hòa Nhơn', 'Xã Hòa Liên', 'Xã Hòa Ninh'],
      },
    ],
  },
  {
    name: 'Tỉnh Bình Dương',
    shortName: 'Bình Dương',
    region: 'Miền Nam',
    lat: 11.1604,
    lng: 106.6669,
    districts: [
      {
        name: 'TP. Thuận An',
        wards: ['Phường Lái Thiêu', 'Phường Vĩnh Phú', 'Phường An Phú', 'Phường Bình Hòa', 'Phường Thuận Giao'],
      },
      {
        name: 'TP. Dĩ An',
        wards: ['Phường Dĩ An', 'Phường An Bình', 'Phường Đông Hòa', 'Phường Tân Đông Hiệp', 'Phường Bình Thắng'],
      },
      {
        name: 'TP. Thủ Dầu Một',
        wards: ['Phường Phú Cường', 'Phường Phú Hòa', 'Phường Hòa Phú', 'Phường Hiệp Thành', 'Phường Phú Mỹ'],
      },
      {
        name: 'TP. Bến Cát',
        wards: ['Phường Mỹ Phước', 'Phường Thới Hòa', 'Phường Tân Định', 'Phường Hòa Lợi'],
      },
      {
        name: 'TP. Tân Uyên',
        wards: ['Phường Uyên Hưng', 'Phường Tân Phước Khánh', 'Phường Thái Hòa', 'Phường Hội Nghĩa'],
      },
      {
        name: 'Huyện Bàu Bàng',
        wards: ['Thị trấn Lai Uyên', 'Xã Trừ Văn Thố', 'Xã Cây Trường II', 'Xã Long Nguyên'],
      },
    ],
  },
  {
    name: 'Tỉnh Đồng Nai',
    shortName: 'Đồng Nai',
    region: 'Miền Nam',
    lat: 10.9574,
    lng: 106.8427,
    districts: [
      {
        name: 'TP. Biên Hòa',
        wards: ['Phường An Bình', 'Phường Long Bình', 'Phường Trảng Dài', 'Phường Tân Hiệp', 'Phường Hiệp Hòa', 'Phường Tam Hiệp'],
      },
      {
        name: 'Huyện Long Thành',
        wards: ['Thị trấn Long Thành', 'Xã Bình Sơn', 'Xã An Phước', 'Xã Tam An', 'Xã Lộc An'],
      },
      {
        name: 'Huyện Nhơn Trạch',
        wards: ['Thị trấn Hiệp Phước', 'Xã Long Tân', 'Xã Đại Phước', 'Xã Phú Hữu', 'Xã Phước An'],
      },
      {
        name: 'Huyện Trảng Bom',
        wards: ['Thị trấn Trảng Bom', 'Xã Hố Nai 3', 'Xã Bắc Sơn', 'Xã An Viễn'],
      },
    ],
  },
  {
    name: 'Tỉnh Bà Rịa - Vũng Tàu',
    shortName: 'BR-VT',
    region: 'Miền Nam',
    lat: 10.346,
    lng: 107.0843,
    districts: [
      {
        name: 'TP. Vũng Tàu',
        wards: ['Phường Thắng Tam', 'Phường 2', 'Phường 8', 'Phường 10', 'Phường Nguyễn An Ninh'],
      },
      {
        name: 'TX. Phú Mỹ',
        wards: ['Phường Phú Mỹ', 'Phường Mỹ Xuân', 'Phường Hắc Dịch', 'Phường Tân Phước'],
      },
      {
        name: 'Huyện Xuyên Mộc',
        wards: ['Thị trấn Phước Bửu', 'Xã Phước Thuận (Hồ Tràm)', 'Xã Bưng Riềng', 'Xã Bình Châu'],
      },
    ],
  },
  {
    name: 'TP. Hải Phòng',
    shortName: 'Hải Phòng',
    region: 'Miền Bắc',
    lat: 20.8449,
    lng: 106.6881,
    districts: [
      {
        name: 'Quận Ngô Quyền',
        wards: ['Phường Máy Chai', 'Phường Cầu Đất', 'Phường Lạch Tray', 'Phường Gia Viên'],
      },
      {
        name: 'Quận Lê Chân',
        wards: ['Phường Kênh Dương', 'Phường Vĩnh Niệm', 'Phường An Biên', 'Phường Đông Hải'],
      },
      {
        name: 'TP. Thủy Nguyên',
        wards: ['Phường Dương Quan', 'Phường Tân Dương', 'Phường Thủy Đường', 'Phường An Lư'],
      },
      {
        name: 'Huyện Cát Hải',
        wards: ['Thị trấn Cát Bà', 'Xã Đồng Bài', 'Xã Nghĩa Lộ', 'Xã Hoàng Châu'],
      },
    ],
  },
  {
    name: 'Tỉnh Khánh Hòa',
    shortName: 'Khánh Hòa',
    region: 'Miền Trung',
    lat: 12.2388,
    lng: 109.1967,
    districts: [
      {
        name: 'TP. Nha Trang',
        wards: ['Phường Lộc Thọ', 'Phường Vĩnh Nguyên', 'Phường Vĩnh Hải', 'Phường Phước Long', 'Xã Vĩnh Thái'],
      },
      {
        name: 'TP. Cam Ranh',
        wards: ['Phường Cam Nghĩa', 'Phường Cam Lộc', 'Phường Ba Ngòi', 'Xã Cam Hải Đông'],
      },
      {
        name: 'Huyện Cam Lâm',
        wards: ['Thị trấn Cam Đức', 'Xã Cam Hải Tây', 'Xã Cam Hòa', 'Xã Suối Tân'],
      },
    ],
  },
  {
    name: 'Tỉnh Long An',
    shortName: 'Long An',
    region: 'Miền Nam',
    lat: 10.6956,
    lng: 106.2431,
    districts: [
      {
        name: 'Huyện Bến Lức',
        wards: ['Thị trấn Bến Lức', 'Xã An Thạnh', 'Xã Lương Hòa', 'Xã Thanh Phú', 'Xã Mỹ Yên'],
      },
      {
        name: 'Huyện Đức Hòa',
        wards: ['Thị trấn Hậu Nghĩa', 'Thị trấn Đức Hòa', 'Xã Đức Hòa Hạ', 'Xã Mỹ Hạnh Nam', 'Xã Hòa Khánh Đông'],
      },
      {
        name: 'Huyện Cần Giuộc',
        wards: ['Thị trấn Cần Giuộc', 'Xã Long Hậu', 'Xã Phước Lý', 'Xã Tân Kim'],
      },
    ],
  },
  {
    name: 'Tỉnh Bắc Ninh',
    shortName: 'Bắc Ninh',
    region: 'Miền Bắc',
    lat: 21.1861,
    lng: 106.0763,
    districts: [
      {
        name: 'TP. Bắc Ninh',
        wards: ['Phường Ninh Xá', 'Phường Võ Cường', 'Phường Đại Phúc', 'Phường Hòa Long'],
      },
      {
        name: 'TP. Từ Sơn',
        wards: ['Phường Đông Ngàn', 'Phường Tân Hồng', 'Phường Phù Khê', 'Phường Trang Hạ'],
      },
      {
        name: 'Huyện Yên Phong',
        wards: ['Thị trấn Chờ', 'Xã Yên Trung', 'Xã Long Châu', 'Xã Đông Tiến'],
      },
    ],
  },
  {
    name: 'Tỉnh Quảng Ninh',
    shortName: 'Quảng Ninh',
    region: 'Miền Bắc',
    lat: 20.9712,
    lng: 107.0448,
    districts: [
      {
        name: 'TP. Hạ Long',
        wards: ['Phường Bãi Cháy', 'Phường Hùng Thắng', 'Phường Hồng Hải', 'Phường Tuần Châu'],
      },
      {
        name: 'TP. Cẩm Phả',
        wards: ['Phường Cẩm Trung', 'Phường Quang Hanh', 'Phường Cửa Ông'],
      },
      {
        name: 'Huyện Vân Đồn',
        wards: ['Thị trấn Cái Rồng', 'Xã Hạ Long', 'Xã Đoàn Kết', 'Xã Đông Xá'],
      },
    ],
  },
  {
    name: 'TP. Cần Thơ',
    shortName: 'Cần Thơ',
    region: 'Miền Nam',
    lat: 10.0452,
    lng: 105.7469,
    districts: [
      {
        name: 'Quận Ninh Kiều',
        wards: ['Phường Tân An', 'Phường Xuân Khánh', 'Phường Hưng Lợi', 'Phường Cái Khế'],
      },
      {
        name: 'Quận Cái Răng',
        wards: ['Phường Hưng Phú', 'Phường Phú Thứ', 'Phường Lê Bình', 'Phường Thường Thạnh'],
      },
      {
        name: 'Quận Bình Thủy',
        wards: ['Phường Long Hòa', 'Phường Bình Thủy', 'Phường An Thới', 'Phường Trà An'],
      },
    ],
  },
  {
    name: 'Tỉnh Lâm Đồng',
    shortName: 'Lâm Đồng',
    region: 'Miền Trung',
    lat: 11.9404,
    lng: 108.4583,
    districts: [
      {
        name: 'TP. Đà Lạt',
        wards: ['Phường 1', 'Phường 3', 'Phường 8', 'Phường 10', 'Phường 11', 'Xã Xuân Thọ'],
      },
      {
        name: 'TP. Bảo Lộc',
        wards: ['Phường 1', 'Phường 2', 'Phường Lộc Tiến', 'Xã Đam B’ri'],
      },
    ],
  },
  {
    name: 'Tỉnh Kiên Giang',
    shortName: 'Kiên Giang',
    region: 'Miền Nam',
    lat: 10.2899,
    lng: 103.984,
    districts: [
      {
        name: 'TP. Phú Quốc',
        wards: ['Phường Dương Đông', 'Phường An Thới', 'Xã Dương Tơ', 'Xã Cửa Dương', 'Xã Gành Dầu'],
      },
      {
        name: 'TP. Rạch Giá',
        wards: ['Phường Vĩnh Thanh Vân', 'Phường An Hòa', 'Phường Vĩnh Lạc'],
      },
    ],
  },
  {
    name: 'TP. Huế',
    shortName: 'Huế',
    region: 'Miền Trung',
    lat: 16.4637,
    lng: 107.5909,
    districts: [
      {
        name: 'Quận Thuận Hóa',
        wards: ['Phường Phú Hội', 'Phường Xuân Phú', 'Phường An Cựu', 'Phường Thủy Xuân'],
      },
      {
        name: 'TX. Hương Thủy',
        wards: ['Phường Phú Bài', 'Phường Thủy Phương', 'Phường Thủy Dương'],
      },
    ],
  },
  {
    name: 'Tỉnh Hưng Yên',
    shortName: 'Hưng Yên',
    region: 'Miền Bắc',
    lat: 20.6464,
    lng: 106.0511,
    districts: [
      {
        name: 'Huyện Văn Giang',
        wards: ['Thị trấn Văn Giang', 'Xã Xuân Quan', 'Xã Phụng Công', 'Xã Nghĩa Trụ', 'Xã Long Hưng'],
      },
      {
        name: 'TP. Hưng Yên',
        wards: ['Phường Hiến Nam', 'Phường An Tảo', 'Phường Lam Sơn'],
      },
    ],
  },
  {
    name: 'Tỉnh Thanh Hóa',
    shortName: 'Thanh Hóa',
    region: 'Miền Trung',
    lat: 19.8067,
    lng: 105.7852,
    districts: [
      {
        name: 'TP. Thanh Hóa',
        wards: ['Phường Đông Hương', 'Phường Điện Biên', 'Phường Đông Vệ', 'Phường Quảng Hưng'],
      },
      {
        name: 'TX. Nghi Sơn',
        wards: ['Phường Hải Hòa', 'Phường Nguyên Bình', 'Phường Mai Lâm'],
      },
    ],
  },
  {
    name: 'Tỉnh Nghệ An',
    shortName: 'Nghệ An',
    region: 'Miền Trung',
    lat: 18.6796,
    lng: 105.6813,
    districts: [
      {
        name: 'TP. Vinh',
        wards: ['Phường Trường Thi', 'Phường Hưng Bình', 'Phường Bến Thủy', 'Phường Nghi Hòa (Cửa Lò)'],
      },
    ],
  },
  {
    name: 'Tỉnh Bình Định',
    shortName: 'Bình Định',
    region: 'Miền Trung',
    lat: 13.7829,
    lng: 109.2197,
    districts: [
      {
        name: 'TP. Quy Nhơn',
        wards: ['Phường Nguyễn Văn Cừ', 'Phường Ghềnh Ráng', 'Xã Nhơn Lý', 'Xã Nhơn Hội'],
      },
    ],
  },
];

// Additional quick-select provinces (district/ward editable freely)
export const EXTRA_PROVINCE_NAMES: string[] = [
  'Tỉnh An Giang', 'Tỉnh Bắc Giang', 'Tỉnh Bắc Kạn', 'Tỉnh Bạc Liêu', 'Tỉnh Bến Tre',
  'Tỉnh Bình Phước', 'Tỉnh Bình Thuận', 'Tỉnh Cà Mau', 'Tỉnh Cao Bằng', 'Tỉnh Đắk Lắk',
  'Tỉnh Đắk Nông', 'Tỉnh Điện Biên', 'Tỉnh Đồng Tháp', 'Tỉnh Gia Lai', 'Tỉnh Hà Giang',
  'Tỉnh Hà Nam', 'Tỉnh Hà Tĩnh', 'Tỉnh Hải Dương', 'Tỉnh Hậu Giang', 'Tỉnh Hòa Bình',
  'Tỉnh Kon Tum', 'Tỉnh Lai Châu', 'Tỉnh Lạng Sơn', 'Tỉnh Lào Cai', 'Tỉnh Nam Định',
  'Tỉnh Ninh Bình', 'Tỉnh Ninh Thuận', 'Tỉnh Phú Thọ', 'Tỉnh Phú Yên', 'Tỉnh Quảng Bình',
  'Tỉnh Quảng Nam', 'Tỉnh Quảng Ngãi', 'Tỉnh Quảng Trị', 'Tỉnh Sóc Trăng', 'Tỉnh Sơn La',
  'Tỉnh Tây Ninh', 'Tỉnh Thái Bình', 'Tỉnh Thái Nguyên', 'Tỉnh Tiền Giang', 'Tỉnh Trà Vinh',
  'Tỉnh Tuyên Quang', 'Tỉnh Vĩnh Long', 'Tỉnh Vĩnh Phúc', 'Tỉnh Yên Bái',
];
