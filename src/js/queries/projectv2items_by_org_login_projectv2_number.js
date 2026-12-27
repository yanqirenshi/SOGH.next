import * as attr from './attributes.js';

// 組織 (org) の、番号 (number) の ProjectV2 の Item。(Item をページ送りする)
// 2 ページめからも、ProjectV2 の項目 (fields など) を取り直す。
// ProjectV2 も Pool に入れるので、ほかの ProjectV2 のクエリと同じく、creator と owner も取る。(yanqirenshi/SOGH.next#128)
// pick は ProjectV2 を返す。(Item の一覧は items。Item が 0 個のときも、ProjectV2 の id が分かるように。yanqirenshi/SOGH.next#108)
// variables: { org: String!, number: Int!, after: String (1 ページめは null) }
const query = `query ($org: String!, $number: Int!, $after: String) {
  organization(login: $org) {
    projectV2(number: $number) {
      ${attr.projectV2()}
      fields(first: ${attr.PROJECT_FIELDS_LIMIT}) {
        nodes {
          ${attr.projectV2Fields()}
        }
      }
      creator {
        ${attr.projectV2Creator()}
      }
      owner {
        ${attr.projectV2Owner()}
      }
      items(${attr.pagination()}) {
        nodes {
          ${attr.projectV2ItemNode()}
        }
        pageInfo {
          ${attr.pageInfo()}
        }
      }
    }
  }
}`;

export default {
    query,
    pick: (data)=> data.organization.projectV2,
};
