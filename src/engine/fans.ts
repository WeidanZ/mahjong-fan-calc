import { FanMatch } from './types';

export interface FanDefinition {
  id: string;
  name: string;
  points: number;
  description: string;
}

export const FAN_DEFINITIONS: Record<string, FanDefinition> = {
  // 88番 (7)
  big_four_winds: { id: 'big_four_winds', name: '大四喜', points: 88, description: '由4副风刻（杠）组成的和牌' },
  big_three_dragons: { id: 'big_three_dragons', name: '大三元', points: 88, description: '和牌时有中发白3副刻子（杠）' },
  all_green: { id: 'all_green', name: '绿一色', points: 88, description: '由23468条及发字中的任何牌组成的和牌' },
  nine_gates: { id: 'nine_gates', name: '九莲宝灯', points: 88, description: '同花色1112345678999门清听同花色任意牌和牌' },
  four_kongs: { id: 'four_kongs', name: '四杠', points: 88, description: '和牌时有4个杠' },
  seven_shifted_pairs: { id: 'seven_shifted_pairs', name: '连七对', points: 88, description: '同花色序数相连的7个对子' },
  thirteen_orphans: { id: 'thirteen_orphans', name: '十三幺', points: 88, description: '3种序数牌一九、7种字牌各1张加其中任意1张成将' },

  // 64番 (6)
  all_terminals: { id: 'all_terminals', name: '清幺九', points: 64, description: '仅由序数牌一、九组成的刻子和牌' },
  little_four_winds: { id: 'little_four_winds', name: '小四喜', points: 64, description: '和牌时有3副风刻（杠）及1对风牌作将' },
  little_three_dragons: { id: 'little_three_dragons', name: '小三元', points: 64, description: '和牌时有2副箭刻（杠）及1对箭牌作将' },
  all_honors: { id: 'all_honors', name: '字一色', points: 64, description: '全部由字牌组成的和牌' },
  four_concealed_pungs: { id: 'four_concealed_pungs', name: '四暗刻', points: 64, description: '有4个暗刻（暗杠）' },
  pure_terminal_chows: { id: 'pure_terminal_chows', name: '一色双龙会', points: 64, description: '同花色2副老少副加5作将' },

  // 48番 (2)
  quadruple_chow: { id: 'quadruple_chow', name: '一色四同顺', points: 48, description: '同花色4副相同的顺子' },
  four_pure_shifted_pungs: { id: 'four_pure_shifted_pungs', name: '一色四节高', points: 48, description: '同花色4副依次递增1点的刻子（杠）' },

  // 32番 (3)
  four_pure_shifted_chows: { id: 'four_pure_shifted_chows', name: '一色四步高', points: 32, description: '同花色4副依次递增1或2点的顺子' },
  three_kongs: { id: 'three_kongs', name: '三杠', points: 32, description: '和牌时有3个杠' },
  all_terminals_and_honors: { id: 'all_terminals_and_honors', name: '混幺九', points: 32, description: '由一九序数牌与字牌共同组成的刻子和牌' },

  // 24番 (9)
  seven_pairs: { id: 'seven_pairs', name: '七对', points: 24, description: '由7个对子组成的和牌' },
  greater_honors_and_knitted: { id: 'greater_honors_and_knitted', name: '七星不靠', points: 24, description: '7张不同字牌与3种花色147/258/369中的7张单牌' },
  all_even_pungs: { id: 'all_even_pungs', name: '全双刻', points: 24, description: '全部由2、4、6、8序数牌组成的刻子和牌' },
  full_flush: { id: 'full_flush', name: '清一色', points: 24, description: '全部由同一种花色的序数牌组成' },
  pure_triple_chow: { id: 'pure_triple_chow', name: '一色三同顺', points: 24, description: '同花色3副相同的顺子' },
  pure_shifted_pungs: { id: 'pure_shifted_pungs', name: '一色三节高', points: 24, description: '同花色3副依次递增1点的刻子（杠）' },
  upper_tiles: { id: 'upper_tiles', name: '全大', points: 24, description: '全部由7、8、9序数牌组成' },
  middle_tiles: { id: 'middle_tiles', name: '全中', points: 24, description: '全部由4、5、6序数牌组成' },
  lower_tiles: { id: 'lower_tiles', name: '全小', points: 24, description: '全部由1、2、3序数牌组成' },

  // 16番 (6)
  pure_straight: { id: 'pure_straight', name: '清龙', points: 16, description: '同花色123、456、789三副顺子' },
  three_suited_terminal_chows: { id: 'three_suited_terminal_chows', name: '三色双龙会', points: 16, description: '2种花色各1副老少副，第3种花色5作将' },
  pure_shifted_chows: { id: 'pure_shifted_chows', name: '一色三步高', points: 16, description: '同花色3副依次递增1或2点的顺子' },
  all_fives: { id: 'all_fives', name: '全带五', points: 16, description: '每副牌及将牌都含有序数5' },
  triple_pung: { id: 'triple_pung', name: '三同刻', points: 16, description: '3种花色同点数的3副刻子（杠）' },
  three_concealed_pungs: { id: 'three_concealed_pungs', name: '三暗刻', points: 16, description: '有3个暗刻（暗杠）' },

  // 12番 (5)
  lesser_honors_and_knitted: { id: 'lesser_honors_and_knitted', name: '全不靠', points: 12, description: '单张3种花色147/258/369（不错位）及字牌共14张' },
  knitted_straight: { id: 'knitted_straight', name: '组合龙', points: 12, description: '3种花色147、258、369不错位组成的9张牌' },
  upper_four: { id: 'upper_four', name: '大于五', points: 12, description: '全部由6、7、8、9序数牌组成' },
  lower_four: { id: 'lower_four', name: '小于五', points: 12, description: '全部由1、2、3、4序数牌组成' },
  big_three_winds: { id: 'big_three_winds', name: '三风刻', points: 12, description: '包含3个风刻（杠）' },

  // 8番 (9)
  mixed_straight: { id: 'mixed_straight', name: '花龙', points: 8, description: '3种花色分别组成123、456、789顺子' },
  reversible_tiles: { id: 'reversible_tiles', name: '推不倒', points: 8, description: '全部由中心对称牌（1234589筒、245689条、白）组成' },
  mixed_triple_chow: { id: 'mixed_triple_chow', name: '三色三同顺', points: 8, description: '3种花色点数相同的3副顺子' },
  mixed_shifted_pungs: { id: 'mixed_shifted_pungs', name: '三色三节高', points: 8, description: '3种花色依次递增1点的3副刻子（杠）' },
  chicken_hand: { id: 'chicken_hand', name: '无番和', points: 8, description: '除花牌外没有任何其他番种成和' },
  last_tile_draw: { id: 'last_tile_draw', name: '妙手回春', points: 8, description: '摸牌墙最后一张牌自摸和牌' },
  last_tile_claim: { id: 'last_tile_claim', name: '海底捞月', points: 8, description: '和牌墙最后一张打出之牌' },
  out_with_replacement: { id: 'out_with_replacement', name: '杠上开花', points: 8, description: '开杠补牌自摸和牌' },
  robbing_the_kong: { id: 'robbing_the_kong', name: '抢杠和', points: 8, description: '和他人加明杠的牌' },

  // 6番 (7)
  all_pungs: { id: 'all_pungs', name: '碰碰和', points: 6, description: '由4副刻子（杠）和将牌组成' },
  half_flush: { id: 'half_flush', name: '混一色', points: 6, description: '由一种花色序数牌和字牌共同组成' },
  mixed_shifted_chows: { id: 'mixed_shifted_chows', name: '三色三步高', points: 6, description: '3种花色依次递增1点的3副顺子' },
  all_types: { id: 'all_types', name: '五门齐', points: 6, description: '万、筒、条、风、箭5门齐备' },
  melded_hand: { id: 'melded_hand', name: '全求人', points: 6, description: '4副牌全吃碰明杠，单钓别人打出的牌和牌' },
  two_concealed_kongs: { id: 'two_concealed_kongs', name: '双暗杠', points: 6, description: '有2个暗杠' },
  two_dragon_pungs: { id: 'two_dragon_pungs', name: '双箭刻', points: 6, description: '有2副箭刻（杠）' },

  // 4番 (4)
  outside_hand: { id: 'outside_hand', name: '全带幺', points: 4, description: '每副牌及将牌都含有一、九或字牌' },
  fully_concealed_hand: { id: 'fully_concealed_hand', name: '不求人', points: 4, description: '无吃碰明杠，自摸和牌' },
  two_melded_kongs: { id: 'two_melded_kongs', name: '双明杠', points: 4, description: '有2个明杠' },
  last_tile: { id: 'last_tile', name: '和绝张', points: 4, description: '和桌面与手牌中已现3张的最后1张' },

  // 2番 (10)
  dragon_pung: { id: 'dragon_pung', name: '箭刻', points: 2, description: '中、发、白任意1副刻子（杠）' },
  prevalent_wind: { id: 'prevalent_wind', name: '圈风刻', points: 2, description: '与圈风相同的风刻（杠）' },
  seat_wind: { id: 'seat_wind', name: '门风刻', points: 2, description: '与门风相同的风刻（杠）' },
  concealed_hand: { id: 'concealed_hand', name: '门前清', points: 2, description: '无吃碰明杠，点炮和牌' },
  all_chows: { id: 'all_chows', name: '平和', points: 2, description: '4副顺子加序数牌作将' },
  tile_hog: { id: 'tile_hog', name: '四归一', points: 2, description: '和牌中有4张相同的牌未开杠' },
  double_pung: { id: 'double_pung', name: '双同刻', points: 2, description: '2种花色点数相同的刻子（杠）' },
  two_concealed_pungs: { id: 'two_concealed_pungs', name: '双暗刻', points: 2, description: '有2个暗刻（暗杠）' },
  concealed_kong: { id: 'concealed_kong', name: '暗杠', points: 2, description: '有1个暗杠' },
  all_simples: { id: 'all_simples', name: '断幺', points: 2, description: '无一、九及字牌' },

  // 1番 (13)
  pure_double_chow: { id: 'pure_double_chow', name: '一般高', points: 1, description: '同花色2副相同的顺子' },
  mixed_double_chow: { id: 'mixed_double_chow', name: '喜相逢', points: 1, description: '2种花色点数相同的2副顺子' },
  short_straight: { id: 'short_straight', name: '连六', points: 1, description: '同花色6张相连的序数牌（2副顺子）' },
  two_terminal_chows: { id: 'two_terminal_chows', name: '老少副', points: 1, description: '同花色123与789两副顺子' },
  terminal_pung: { id: 'terminal_pung', name: '幺九刻', points: 1, description: '一九或非圈门风的风牌刻子（杠）' },
  melded_kong: { id: 'melded_kong', name: '明杠', points: 1, description: '有1个明杠' },
  one_voided_suit: { id: 'one_voided_suit', name: '缺一门', points: 1, description: '缺万、筒、条中的一种花色' },
  no_honors: { id: 'no_honors', name: '无字', points: 1, description: '没有任何字牌' },
  edge_wait: { id: 'edge_wait', name: '边张', points: 1, description: '单听12等3或89等7' },
  closed_wait: { id: 'closed_wait', name: '嵌张', points: 1, description: '单听两张牌中间的那一张' },
  single_wait: { id: 'single_wait', name: '单钓将', points: 1, description: '单钓将牌成和' },
  self_draw: { id: 'self_draw', name: '自摸', points: 1, description: '自己摸牌成和' },
  flower_tiles: { id: 'flower_tiles', name: '花牌', points: 1, description: '每张花牌计1番（不计入8番起和）' },
};

export const ALL_81_FAN_IDS = Object.keys(FAN_DEFINITIONS);

export function makeFan(id: string, count = 1): FanMatch {
  const def = FAN_DEFINITIONS[id];
  if (!def) {
    throw new Error(`Unknown fan id: ${id}`);
  }
  return {
    id: def.id,
    name: def.name,
    points: def.points,
    count,
    description: def.description,
  };
}
