// Player totals come from the same frozen 2025/26 bank as Higher or Lower.
const albionBridgeTopics = (() => {
  const appearancesSource = ['Albion Premier League appearances', 'https://www.myfootballfacts.com/premier-league/all-time-premier-league/clubs/brighton-and-hove-albion/brighton-hove-albion-premier-league-appearances/'];
  const goalsSource = ['Albion Premier League goals', 'https://www.myfootballfacts.com/premier-league/all-time-premier-league/clubs/brighton-and-hove-albion/brighton-hove-albion-premier-league-goalscorers/'];
  const goals = new Map(higherLowerBank.goals);
  const playerCards = (totals, stat, rule) => higherLowerBank.appearances.map(([label]) => {
    const value = totals.get(label) ?? 0;
    return { label, safe: rule(value), note: `${value} Premier League ${stat}${value === 1 ? '' : 's'} for Albion through 2025/26.` };
  });
  const namedCards = (names, safe, note) => names.map(label => ({ label, safe, note }));
  const arrivals = [
    ['Kaoru Mitoma', 'Kawasaki Frontale', 'Japan'],
    ['Moisés Caicedo', 'Independiente del Valle', 'Ecuador'],
    ['Alexis Mac Allister', 'Argentinos Juniors', 'Argentina'],
    ['Pervis Estupiñán', 'Villarreal', 'Spain'],
    ['Yves Bissouma', 'Lille', 'France'],
    ['Pascal Groß (2017)', 'Ingolstadt', 'Germany'],
    ['José Izquierdo', 'Club Brugge', 'Belgium'],
    ['Alireza Jahanbakhsh', 'AZ Alkmaar', 'Netherlands'],
    ['Leandro Trossard', 'Genk', 'Belgium'],
    ['Simon Adingra', 'Nordsjælland', 'Denmark'],
    ['Bart Verbruggen', 'Anderlecht', 'Belgium'],
    ['Mats Wieffer', 'Feyenoord', 'Netherlands'],
    ['Carlos Baleba', 'Lille', 'France'],
    ['Julio Enciso', 'Libertad', 'Paraguay'],
    ['Facundo Buonanotte', 'Rosario Central', 'Argentina'],
    ['Valentín Barco', 'Boca Juniors', 'Argentina'],
    ['Brajan Gruda', 'Mainz', 'Germany'],
    ['Ferdi Kadıoğlu', 'Fenerbahçe', 'Türkiye'],
    ["Matt O’Riley", 'Celtic', 'Scotland'],
    ['Leonardo Ulloa (2013)', 'Almería', 'Spain'],
    ['Enock Mwepu', 'Red Bull Salzburg', 'Austria'],
    ['Marc Cucurella', 'Getafe', 'Spain'],
    ['Jürgen Locadia', 'PSV', 'Netherlands'],
    ['Igor Julio', 'Fiorentina', 'Italy'],
    ['Maxim De Cuyper', 'Club Brugge', 'Belgium'],
    ['Charalampos Kostoulas', 'Olympiacos', 'Greece'],
    ['Danny Welbeck', 'Watford', 'England'],
    ['Adam Lallana', 'Liverpool', 'England'],
    ['James Milner', 'Liverpool', 'England'],
    ['Neal Maupay', 'Brentford', 'England'],
    ['Adam Webster', 'Bristol City', 'England'],
    ['Dan Burn', 'Wigan Athletic', 'England'],
    ['Tariq Lamptey', 'Chelsea', 'England'],
    ['Shane Duffy', 'Blackburn Rovers', 'England'],
    ['Georginio Rutter', 'Leeds United', 'England'],
    ['Yankuba Minteh', 'Newcastle United', 'England'],
    ['João Pedro', 'Watford', 'England'],
    ['Billy Gilmour', 'Chelsea', 'England'],
    ['Glenn Murray (2008)', 'Rochdale', 'England'],
    ['Bobby Zamora (2015)', 'Queens Park Rangers', 'England']
  ];

  const managers = [
    ['Fabian Hürzeler', 'Appointed in 2024.'],
    ['Roberto De Zerbi', 'Appointed in 2022.'],
    ['Graham Potter', 'Appointed in 2019.'],
    ['Chris Hughton', 'Appointed in 2014.'],
    ['Sami Hyypiä', 'Appointed in 2014.'],
    ['Óscar García', 'Appointed in 2013.'],
    ['Gus Poyet', 'Appointed in 2009.'],
    ['Russell Slade', 'Appointed in 2009.'],
    ['Micky Adams', 'Had two spells, starting in 1999 and 2008.'],
    ['Dean Wilkins', 'Took charge in 2006.'],
    ['Mark McGhee', 'Appointed in 2003.'],
    ['Steve Coppell', 'Appointed in 2002.'],
    ['Martin Hinshelwood', 'Took the permanent job in 2002.'],
    ['Peter Taylor (2001)', 'Took charge in 2001.'],
    ['Jeff Wood', 'Took charge in 1999.'],
    ['Brian Horton', 'Appointed in 1998.'],
    ['Steve Gritt', 'Appointed in 1996.'],
    ['Jimmy Case', 'Took charge in 1995.'],
    ['Liam Brady', 'Appointed in 1993.'],
    ['Barry Lloyd', 'Took charge in 1987.'],
    ['Chris Cattlin', 'Took charge in 1983.'],
    ['Jimmy Melia', 'Led Albion to the 1983 FA Cup final.'],
    ['Mike Bailey', 'Appointed in 1981.'],
    ['Alan Mullery', 'Had two spells, starting in 1976 and 1986.'],
    ['Brian Clough', 'Appointed in 1973.'],
    ['Pat Saward', 'Appointed in 1970.'],
    ['Archie Macaulay', 'Appointed in 1963.'],
    ['Billy Lane', 'Took charge in 1951.']
  ];
  const otherBosses = ['Nathan Jones', 'Paul Trollope', 'Billy Reid', 'Bruno Saltor', 'Iñigo Calderón', 'Alan Curbishley', 'Tony Pulis', 'Steve Bruce', 'Sean Dyche', 'Sam Allardyce', 'Eddie Howe', 'Roy Hodgson', 'Neil Warnock', 'Harry Redknapp', 'David Moyes', 'Steve Cooper'];
  const debutOpponents = ['Manchester City', 'Manchester United', 'Tottenham', 'Liverpool', 'Chelsea', 'Arsenal', 'Burnley', 'Everton', 'Leicester City', 'Newcastle United', 'Crystal Palace', 'Bournemouth', 'West Ham United', 'Watford', 'Huddersfield Town', 'Southampton', 'Swansea City', 'Stoke City', 'West Bromwich Albion'];
  const secondSeason = ['Wolverhampton Wanderers', 'Fulham', 'Cardiff City'];
  const thirdSeason = ['Aston Villa', 'Norwich City', 'Sheffield United'];
  const otherClubs = ['Leeds United', 'Brentford', 'Sunderland', 'Queens Park Rangers', 'Reading', 'Millwall', 'Birmingham City', 'Derby County', 'Blackburn Rovers', 'Portsmouth', 'Wigan Athletic', 'Hull City', 'Ipswich Town'];

  return [
    {
      title: 'Premier League scorers',
      prompt: 'Scored a Premier League goal for Albion',
      cards: playerCards(goals, 'goal', value => value > 0),
      sources: [goalsSource, appearancesSource]
    },
    {
      title: 'Albion bosses',
      prompt: 'Appointed permanent men’s first-team manager or head coach by Albion through 2025/26',
      cards: [
        ...managers.map(([label, note]) => ({ label, note, safe: true })),
        ...namedCards(otherBosses, false, 'Did not hold the permanent Albion job through 2025/26.')
      ],
      sources: [['Soccerbase manager records', 'https://www.soccerbase.com/teams/team.sd?teamTabs=managers&team_id=381'], ['Albion first-team history', 'https://www.brightonandhovealbion.com/mens-first-team-history']]
    },
    {
      title: 'Signed from abroad',
      prompt: 'Their previous club before the listed permanent Albion move was outside England',
      cards: arrivals.map(([label, club, country]) => ({ label, safe: country !== 'England', note: `Previous club: ${club} (${country}).` })),
      sources: [['Transfermarkt arrivals', 'https://www.transfermarkt.com/brighton-amp-hove-albion/transferrekorde/verein/1237'], ['2019/20', 'https://www.transfermarkt.com/brighton-amp-hove-albion/transfers/verein/1237/saison_id/2019'], ['2020/21', 'https://www.transfermarkt.com/brighton-amp-hove-albion/transfers/verein/1237/saison_id/2020']]
    },
    {
      title: '50 Premier League games',
      prompt: 'Made at least 50 Premier League appearances for Albion',
      cards: playerCards(new Map(higherLowerBank.appearances), 'appearance', value => value >= 50),
      sources: [appearancesSource]
    },
    {
      title: 'First Premier League opponents',
      prompt: 'Faced Albion in the Premier League between 2017/18 and 2019/20',
      cards: [
        ...namedCards(debutOpponents, true, 'Played Albion home and away in the 2017/18 Premier League.'),
        ...namedCards(secondSeason, true, 'First faced Albion in the Premier League in 2018/19.'),
        ...namedCards(thirdSeason, true, 'First faced Albion in the Premier League in 2019/20.'),
        ...namedCards(otherClubs, false, 'Was outside the Premier League in all three seasons.')
      ],
      sources: [
        ['2017/18 Premier League table', 'https://datencenter.dfb.de/en/data-center/premier-league/2017-2018/current'],
        ['2018/19 Premier League table', 'https://rsssf.github.io/tables/eng2019.html'],
        ['2019/20 Premier League table', 'https://www.rsssf.org/tablese/eng2020.html']
      ]
    }
  ];
})();
