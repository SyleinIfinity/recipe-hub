// Exact names only. These labels never participate in ingredient identity or merging.
const aisles = new Map();
function register(group, names) {
  for (const name of names.split('|')) aisles.set(name, group);
}
register(
  'Rau củ & trái cây',
  'bí đỏ|bí ngòi|bông cải xanh|bắp cải|bạc hà|cam|chanh|chuối|cà chua|cà chua bi|cà chua nghiền|cà rốt|cà tím|cải làn|cải thìa|củ dền|củ thì là|dâu tây|dưa leo|dứa|giá đỗ|gừng|hành lá|hành tây|hành tím|khoai lang|khoai tây|mâm xôi|nấm mỡ|nấm hương|rau mùi|rau mùi tây|rau răm|rau thì là|rau thơm|riềng|sả|táo|tỏi|tỏi tây|việt quất|xà lách|đu đủ xanh|đậu hà lan|đậu que|ớt|ớt chuông|ớt chuông đỏ',
);
register(
  'Thịt & gia cầm',
  'đùi gà|ức gà|thịt đùi gà|thịt gà|gà|thịt bò|thịt bò xay|thịt lợn|thịt heo|thịt heo xay|thăn bò|thăn heo|sườn cốt lết heo|xương bò|thịt xông khói|thịt ba chỉ',
);
register(
  'Cá & hải sản',
  'cá chẽm|cá hồi|cá hồi vân|cá hồng|cá mòi|cá thu|cá ngừ|cá ngừ đóng hộp|phi lê cá chẽm|phi lê cá trắng|tôm|mực|cua|nghêu',
);
register(
  'Trứng & sữa',
  'trứng|trứng gà|trứng vịt|sữa|sữa tươi|sữa đặc|sữa chua|sữa chua không đường|sữa chua hy lạp|kem tươi|kem chua|bơ lạt|cream cheese|phô mai|phô mai parmesan|phô mai mozzarella',
);
register(
  'Gia vị & nước sốt',
  'muối|muối hạt|đường|đường nâu|đường thốt nốt|nước mắm|xì dầu|hắc xì dầu|nước tương|tiêu|tiêu đen|giấm|giấm gạo|dầu ăn|dầu hào|dầu mè|dầu ô liu|bột nghệ|bột ớt|bột quế|bột gừng|quế|hoa hồi|tương cà|mù tạt|mật ong|sốt bbq|sốt cà ri đỏ|ớt khô',
);
register(
  'Gạo, mì & ngũ cốc',
  'gạo|gạo basmati|gạo arborio|gạo hạt ngắn|gạo nếp|cơm trắng|bún|bún tươi|bánh phở|mì|mì ống|mì gạo|mì trứng|nui|mì gạo bản rộng|penne|spaghetti|fettuccine|linguine|udon|couscous|quinoa|yến mạch',
);
register(
  'Đồ khô',
  'bột mì|bột bắp|bột khoai tây|bột nở|bột chiên xù|men khô|hạnh nhân|hạt điều|lạc rang|mè|đậu gà khô|đậu lăng|đậu lăng vàng|nấm hương khô',
);

export function shoppingGroup(name, group) {
  return (
    group?.trim() ||
    aisles.get(
      name.trim().normalize('NFC').replace(/\s+/gu, ' ').toLowerCase(),
    ) ||
    'Khác'
  );
}
