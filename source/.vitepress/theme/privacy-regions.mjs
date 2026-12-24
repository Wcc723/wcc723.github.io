// 歐洲經濟區、英國、瑞士：GA4 consent 用的 CONSENT_REGIONS（workspace shared/shell/analytics.mjs），
// 加上 ISO 3166 另外編碼、屬於歐盟的海外領土。Meta 像素（lib/seo.mjs）在這些地方不載。
import { CONSENT_REGIONS } from './shared/shell/analytics.mjs'

export const EEA_REGIONS = [...CONSENT_REGIONS, 'AX', 'GF', 'GP', 'MQ', 'RE', 'YT', 'MF']
