/**
 * Places people name in their own language or that no airport is called after: cities with several airports
 * (some named after another town), islands and states. The first airport is the main one.
 */
export const METROS: [names: string, iata: string][] = [
  ["paris", "CDG ORY BVA LBG"], ["londres|london", "LHR LGW STN LTN LCY SEN"], ["new york|new york city|nyc|ny", "JFK EWR LGA"], ["milan|milano", "MXP LIN BGY"],
  ["tokyo", "HND NRT"], ["moscou|moscow", "SVO DME VKO ZIA"], ["rome|roma", "FCO CIA"], ["istanbul", "IST SAW"], ["chicago", "ORD MDW"], ["washington|washington dc", "IAD DCA BWI"],
  ["houston", "IAH HOU"], ["dallas", "DFW DAL"], ["los angeles", "LAX BUR LGB"], ["san francisco", "SFO OAK"], ["miami", "MIA FLL"], ["sao paulo", "GRU CGH VCP"], ["rio|rio de janeiro", "GIG SDU"],
  ["buenos aires", "EZE AEP"], ["seoul", "ICN GMP"], ["osaka", "KIX ITM UKB"], ["shanghai", "PVG SHA"], ["pekin|beijing", "PEK PKX"], ["kuala lumpur", "KUL SZB"], ["bangkok", "BKK DMK"],
  ["jakarta", "CGK HLP"], ["stockholm", "ARN BMA NYO"], ["oslo", "OSL TRF"], ["bruxelles|brussels", "BRU CRL"], ["dubai", "DXB DWC"], ["teheran|tehran", "IKA THR"], ["toronto", "YYZ YTZ"],
  ["johannesburg", "JNB HLA"], ["bali", "DPS"], ["berlin", "BER"], ["taipei", "TPE TSA"], ["melbourne", "MEL AVV"], ["doha", "DOH"], ["belfast", "BFS BHD"], ["glasgow", "GLA PIK"],
  ["singapour|singapore", "SIN"], ["geneve|geneva|genf", "GVA"], ["vienne|vienna|wien", "VIE"], ["lisbonne|lisbon|lisboa", "LIS"], ["athenes|athens", "ATH"], ["le caire|caire|cairo", "CAI SPX"],
  ["varsovie|warsaw|warszawa", "WAW WMI"], ["venise|venice|venezia", "VCE TSF"], ["copenhague|copenhagen", "CPH"], ["barcelone|barcelona", "BCN"], ["alger|algiers", "ALG"], ["montreal", "YUL"],
  ["francfort|frankfurt", "FRA"], ["munich|munchen", "MUC"], ["delhi|new delhi", "DEL"], ["bombay|mumbai", "BOM"], ["le cap|cape town", "CPT"], ["naples|napoli", "NAP"], ["edimbourg|edinburgh", "EDI"],
  ["mexico city|mexico df|ciudad de mexico", "MEX NLU TLC"], ["ho chi minh|ho chi minh city|ho chi minh ville|saigon", "SGN"], ["bangalore|bengaluru", "BLR"], ["tenerife|teneriffe", "TFS TFN"],
  ["portland", "PDX"], ["tahiti|papeete", "PPT"], ["la reunion|reunion", "RUN ZSE"], ["corse|corsica", "AJA BIA FSC CLY"], ["sardaigne|sardinia", "CAG OLB AHO"], ["sicile|sicily", "CTA PMO TPS CIY"],
  ["majorque|mallorca|majorca", "PMI"], ["crete", "HER CHQ"], ["canaries|iles canaries|canary islands", "TFS LPA TFN ACE FUE SPC"], ["hawaii", "HNL OGG KOA LIH"],
  ["californie|california", "LAX SFO SAN SJC OAK SMF BUR SNA ONT LGB PSP"], ["floride|florida", "MIA MCO FLL TPA RSW JAX PBI SFB"], ["texas", "DFW IAH DAL HOU AUS SAT ELP"],
];

/** Every name of the place `name` stands for, in the languages above, with its airports' codes. */
export function namesOf(name: string): string[] {
  const entry = METROS.find(([names]) => names.split("|").includes(name));
  return entry ? [...entry[0].split("|"), ...entry[1].toLowerCase().split(" ")] : [name];
}
