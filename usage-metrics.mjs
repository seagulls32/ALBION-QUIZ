export const bucketCount = 1024;
const weekMs = 604800000;
const mondayOffset = 259200000;
export const weekNumber = time => Math.floor((time + mondayOffset) / weekMs);
export const mondayOf = week => new Date(week * weekMs - mondayOffset);

export const games = {
  xi: 'Starting XI', who: 'Who Am I?', topten: 'Top Ten',
  penalties: 'Penalty Shootout', higherlower: 'Higher or Lower', bridge: 'Albion Bridge',
  xishared: 'Starting XI Play Together', whoshared: 'Who Am I? Battle',
  topshared: 'Top Ten Play Together', penshared: 'Penalty Shootout Multiplayer'
};

export function contribution(random = crypto) {
  const [bucket, word] = random.getRandomValues(new Uint32Array(2));
  return { bucket: bucket % bucketCount, rank: Math.min(25, Math.clz32(word) + 1) };
}

export function estimate(registers = {}) {
  const ranks = Array.from({length: bucketCount}, (_, bucket) => {
    const rank = registers['b' + bucket];
    return Number.isInteger(rank) && rank > 0 && rank <= 25 ? rank : 0;
  });
  const empty = ranks.filter(rank => rank === 0).length;
  const raw = (0.7213 / (1 + 1.079 / bucketCount)) * bucketCount ** 2 /
    ranks.reduce((total, rank) => total + 2 ** -rank, 0);
  return Math.round(empty && raw < 2.5 * bucketCount ? bucketCount * Math.log(bucketCount / empty) : raw);
}
