/** Epoch AI writes the lab behind Grok as SpaceXAI in some files and SpaceXSI in others. The site uses one name. */
export const ownerName = (raw: string): string => raw.replace(/SpaceX[AS]I/g, 'xAI (SpaceXAI)');
