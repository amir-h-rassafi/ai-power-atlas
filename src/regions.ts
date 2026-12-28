/** Which part of the world a country belongs to, and the kit ink that part is drawn in. */
const list = (s: string): Set<string> => new Set(s.split(' '));
const EUROPE = list('ALB AND AUT BEL BGR BIH BLR CHE CYP CYN CZE DEU DNK ESP EST FIN FRA GBR GRC GRL HRV HUN IRL ISL ITA KOS XKX LTU LUX LVA MDA MKD MLT MNE NLD NOR POL PRT ROU RUS SRB SVK SVN SWE UKR');
const MIDEAST = list('ARE BHR IRN IRQ ISR JOR KWT LBN OMN PSE PSX QAT SAU SYR TUR YEM');
const AMERICAS = list('ARG BHS BLZ BOL BRA CAN CHL COL CRI CUB DOM ECU FLK GTM GUY HND HTI JAM MEX NIC PAN PER PRI PRY SLV SUR TTO URY VEN');
const AFRICA = list('AGO BDI BEN BFA BWA CAF CIV CMR COD COG DJI DZA EGY ERI ESH ETH GAB GHA GIN GMB GNB GNQ KEN LBR LBY LSO MAR MDG MLI MOZ MRT MWI NAM NER NGA RWA SDN SDS SSD SEN SLE SOL SOM SWZ TCD TGO TUN TZA UGA ZAF ZMB ZWE');

export const REGIONS: [string, string][] = [['--us', 'United States'], ['--china', 'China'], ['--europe', 'Europe'], ['--asia', 'Asia-Pacific'], ['--mideast', 'Middle East'], ['--americas', 'Rest of Americas'], ['--africa', 'Africa']];
export const toneOf = (iso: string): string => iso === 'USA' ? '--us' : iso === 'CHN' ? '--china' : EUROPE.has(iso) ? '--europe' : MIDEAST.has(iso) ? '--mideast' : AMERICAS.has(iso) ? '--americas' : AFRICA.has(iso) ? '--africa' : '--asia';
