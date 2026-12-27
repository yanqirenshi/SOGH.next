// プロジェクトのフィールドの一覧 (ProjectV2 の fields()) が、取り方によって欠けないことのテスト。(yanqirenshi/SOGH.next#128)
//   - プロジェクトの fields を取る 7 つのクエリは、どれも 100 個まで、同じ項目を取る。
//   - 日時 (updatedAt) が同じでも、fields の中身が違えば、来た一覧で置き換える。
//   - Item を取る 2 つのメソッドは、取った ProjectV2 も、Pool に入れる。(creator と owner も読める。items は入れない)
//   - fields() は、fields を取っていないときは、落ちずに空の配列を返す。
//
// 動かし方:
//   npm test
//
// GitHub には、つながない。にせの fetch (test/fake-fetch.mjs) を使う。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import Sogh from '../src/js/Sogh.js';
import * as queries from '../src/js/queries/index.js';
import * as attr from '../src/js/queries/attributes.js';
import { fakeFetch, withFetch } from './fake-fetch.mjs';

const T1 = '2026-11-01T09:00:00Z';
const T2 = '2026-11-02T09:00:00Z';

const USER = { __typename: 'User', id: 'U_1', login: 'octocat', updatedAt: T1 };

const GRAPHQL_ERROR = { json: { data: null, errors: [{ type: 'INTERNAL', message: 'boom' }] } };

const field = (n, name=`Field ${n}`)=> ({ id: `PVTF_${n}`, name, dataType: 'TEXT', createdAt: T1, updatedAt: T1 });

// フィールドが 23 個あるプロジェクト。(自分で作ったフィールドは、あとのほうに並ぶ)
const FIELDS = [...Array.from({ length: 22 }, (_, i)=> field(i + 1)), field(23, 'NextAction.Date')];

const names = (project)=> project.fields().map(f=> f.name);

/* ****************************************************************
 * にせの応答
 * **************************************************************** */

const page_info = (has_next=false, end_cursor=null)=> ({ endCursor: end_cursor, hasNextPage: has_next, hasPreviousPage: false, startCursor: null });

// プロジェクトの fields を取る 7 つのメソッド。(メソッド・引数・クエリの名前・応答の data を作る関数)
const FETCHES = [
    ['asyncFetchProjectsV2ByViewer',                       [],             'projectsv2_by_user',
     (project)=> ({ user: { projectsV2: { nodes: [project], pageInfo: page_info() } } })],
    ['asyncFetchProjectsV2ByTeam',                         ['T_1'],        'projectsv2_by_team',
     (project)=> ({ node: { projectsV2: { edges: [{ node: project }], pageInfo: page_info() } } })],
    ['asyncFetchProjectsV2WithItemsByTeam',                ['T_1'],        'projectsv2_with_items_by_team',
     (project)=> ({ node: { projectsV2: { edges: [{ node: project }], pageInfo: page_info() } } })],
    ['asyncFetchProjectV2ByUserLoginProjectV2Number',      ['octocat', 3], 'projectv2_by_user_login_projectv2_number',
     (project)=> ({ user: { projectV2: project } })],
    ['asyncFetchProjectV2ByOrgLoginProjectV2Number',       ['octocat', 3], 'projectv2_by_org_login_projectv2_number',
     (project)=> ({ organization: { projectV2: project } })],
    ['asyncFetchProjectV2ItemsByUserLoginProjectV2Number', ['octocat', 3], 'projectv2items_by_user_login_projectv2_number',
     (project)=> ({ user: { projectV2: { ...project, items: { nodes: [], pageInfo: page_info() } } } })],
    ['asyncFetchProjectV2ItemsByOrgLoginProjectV2Number',  ['octocat', 3], 'projectv2items_by_org_login_projectv2_number',
     (project)=> ({ organization: { projectV2: { ...project, items: { nodes: [], pageInfo: page_info() } } } })],
];

// クエリの fields の件数。
const fieldsLimits = (query)=> [...query.matchAll(/\bfields\(first: (\d+)\)/g)].map(m=> Number(m[1]));

// GitHub と同じく、フィールドを、クエリに書いた件数までしか返さない応答。
function respond (code, data) {
    const [first] = fieldsLimits(queries[code].query);

    return { json: { data: data({
        __typename: 'ProjectV2', id: 'PVT_1', number: 3, title: 'プロジェクト', updatedAt: T1,
        fields: { nodes: FIELDS.slice(0, first) },
    }) } };
}

// viewer が入った Sogh。(asyncFetchProjectsV2ByViewer は、viewer の login を使う)
function soghWithViewer () {
    const sogh = new Sogh();

    sogh.viewer(sogh.node2user(USER));

    return sogh;
}

/* ****************************************************************
 * クエリ
 * **************************************************************** */

test('プロジェクトの fields を取る 7 つのクエリは、どれも 100 個まで取る。数は、attributes.js の PROJECT_FIELDS_LIMIT の 1 か所で決める', ()=> {
    assert.equal(attr.PROJECT_FIELDS_LIMIT, 100);

    const codes = Object.keys(queries).filter(code=> /\bfields\(/.test(queries[code].query));

    assert.deepEqual(codes.sort(), FETCHES.map(([,, code])=> code).sort());

    for (const code of codes) {
        assert.deepEqual(fieldsLimits(queries[code].query), [100], code);

        // クエリのファイルに、数を直に書かない。
        const text = fs.readFileSync(new URL(`../src/js/queries/${code}.js`, import.meta.url), 'utf8');

        assert.equal(/\bfields\(first: \d/.test(text), false, code);
    }
});

test('プロジェクトの fields を取る 7 つのクエリは、どれも、プロジェクトの同じ項目 (選択肢の options・イテレーションの configuration・creator・owner も) を取る', ()=> {
    const squash = (text)=> text.replace(/\s+/g, ' ');

    const expected = squash(`${attr.projectV2()} fields(first: 100) { nodes { ${attr.projectV2Fields()} } }
                             creator { ${attr.projectV2Creator()} } owner { ${attr.projectV2Owner()} }`);

    assert.match(expected, /options \{/);
    assert.match(expected, /configuration \{/);

    for (const [,, code] of FETCHES)
        assert.ok(squash(queries[code].query).includes(expected), code);
});

/* ****************************************************************
 * 取り方と、取る順番
 * **************************************************************** */

for (const [method, args, code, data] of FETCHES) {
    test(`${method}: 新しい Pool で取っても、そのあとに別の取り方をしても、フィールドの一覧は欠けない`, async ()=> {
        const sogh = soghWithViewer();

        await withFetch(fakeFetch([respond(code, data)]), ()=> sogh[method](...args));

        assert.equal(sogh.projectV2('PVT_1').fields().length, 23);

        for (const [method2, args2, code2, data2] of FETCHES) {
            const sogh = soghWithViewer();
            const fake = fakeFetch([respond(code, data), respond(code2, data2)]);

            await withFetch(fake, async ()=> {
                await sogh[method](...args);
                await sogh[method2](...args2);
            });

            assert.deepEqual(names(sogh.projectV2('PVT_1')), FIELDS.map(f=> f.name), `${method} → ${method2}`);
        }
    });
}

/* ****************************************************************
 * 重ね方
 * **************************************************************** */

const projectNode = (patch={})=> ({
    __typename: 'ProjectV2', id: 'PVT_1', number: 3, title: 'もとの題名', updatedAt: T1,
    fields: { nodes: [field(1), field(2)] },
    ...patch,
});

test('日時が同じで、フィールドが増えた・減った・名前が変わったときは、来た一覧で置き換える', ()=> {
    for (const nodes of [
        [field(1), field(2), field(3)],
        [field(1)],
        [field(1), field(2, '新しい名前')],
    ]) {
        const sogh = new Sogh();
        const project = sogh.node2projectV2(projectNode());

        assert.equal(project.merge(projectNode({ fields: { nodes } })), 'refreshed');
        assert.deepEqual(project.fields(), nodes);
        assert.equal(project.reload(), null, 'reload は変えない');
    }
});

test('日時が同じで、フィールドの中身が同じときは、重ねない。core を作り直さない', ()=> {
    const sogh = new Sogh();
    const project = sogh.node2projectV2(projectNode());
    const core = project.core();

    assert.equal(project.merge(projectNode()), 'kept');
    assert.equal(project.core(), core);
});

test('日時が同じで reload が無いなら、ProjectV2 のほかの項目 (title など) は、これまでどおり上書きしない', ()=> {
    const sogh = new Sogh();
    const project = sogh.node2projectV2(projectNode());

    sogh.node2projectV2(projectNode({ title: '新しい題名', fields: { nodes: [field(3)] } }));

    assert.equal(project.title(), 'もとの題名');
    assert.deepEqual(names(project), ['Field 3'], 'fields だけは重なる');
});

test('来た node に fields が無いとき (Item の project など) と、来たほうが古いときは、手元の一覧が残る', ()=> {
    const sogh = new Sogh();
    const project = sogh.node2projectV2(projectNode({ updatedAt: T2 }));

    sogh.node2projectV2Item({
        __typename: 'ProjectV2Item', id: 'PVTI_1', updatedAt: T2,
        project: { __typename: 'ProjectV2', id: 'PVT_1', number: 3, updatedAt: T2 },
    });

    assert.deepEqual(names(project), ['Field 1', 'Field 2']);

    assert.equal(project.merge(projectNode({ fields: { nodes: [field(3)] } })), 'kept');
    assert.deepEqual(names(project), ['Field 1', 'Field 2']);
});

/* ****************************************************************
 * Item を取るメソッド
 * **************************************************************** */

const itemNode = (id)=> ({
    __typename: 'ProjectV2Item', id, updatedAt: T1,
    project: { __typename: 'ProjectV2', id: 'PVT_1', number: 3, updatedAt: T1, owner: USER },
});

// Item を取るクエリの、1 ページ分の応答。(owner は 'user' か 'organization')
const page = (owner, ids, patch={}, ...paging)=> ({
    json: { data: { [owner]: { projectV2: projectNode({
        readme: '$Priority: h',
        items: { nodes: ids.map(itemNode), pageInfo: page_info(...paging) },
        ...patch,
    }) } } },
});

const ITEM_METHODS = [
    ['asyncFetchProjectV2ItemsByUserLoginProjectV2Number', 'user',         'projectv2items_by_user_login_projectv2_number'],
    ['asyncFetchProjectV2ItemsByOrgLoginProjectV2Number',  'organization', 'projectv2items_by_org_login_projectv2_number'],
];

for (const [method, owner, code] of ITEM_METHODS) {
    test(`${method}: 取った ProjectV2 も、Pool に入れる。Item が 0 個のときも入れる。戻り値は、Item の id の配列のまま`, async ()=> {
        for (const ids of [['PVTI_1', 'PVTI_2'], []]) {
            const sogh = new Sogh();

            const got = await withFetch(fakeFetch([page(owner, ids)]), ()=> sogh[method]('octocat', 3));

            assert.deepEqual(got, ids);

            const project = sogh.projectV2('PVT_1');

            assert.deepEqual(names(project), ['Field 1', 'Field 2']);
            assert.equal(project.title(), 'もとの題名');
            assert.equal(project.priority(), 'h', 'README の属性も読める');
            assert.equal(project.reload(), null, '入れ子ではなく、主に取った node として入れる');
            assert.deepEqual(project.itemsInPool().map(i=> i.id()), ids);
        }
    });

    test(`${method}: 取った ProjectV2 の creator と owner が読める。Item が 0 個のときも読める`, async ()=> {
        // GitHub と同じく、クエリが ProjectV2 の項目として取っているものだけを返す。(items の中の creator と owner は、見ない)
        const [head] = queries[code].query.split(/\bitems\(/);
        const people = Object.fromEntries(['creator', 'owner'].filter(key=> head.includes(`${key} {`)).map(key=> [key, USER]));

        for (const ids of [[], ['PVTI_1']]) {
            const sogh = new Sogh();

            await withFetch(fakeFetch([page(owner, ids, people)]), ()=> sogh[method]('octocat', 3));

            const project = sogh.projectV2('PVT_1');

            // creator は、プロジェクトの画面の題名 (components/ProjectV2/Title.js) と、href が読む。
            assert.equal(project.creator().login(), 'octocat');
            assert.equal(sogh.href('project-v2', project), '/scrum/users/octocat/projects/3');
            assert.equal(project.owner().login(), 'octocat');
        }
    });

    test(`${method}: 1 ページ分の items は、ProjectV2 の中身に入れない (中身に入っている Item の一覧は、そのまま)`, async ()=> {
        const sogh = new Sogh();
        const pages = ()=> fakeFetch([page(owner, ['PVTI_1'], {}, true, 'C1'), page(owner, ['PVTI_2'])]);

        await withFetch(pages(), ()=> sogh[method]('octocat', 3));

        const project = sogh.projectV2('PVT_1');

        assert.equal('items' in project.core(), false);
        assert.deepEqual(project.itemsInPool().map(i=> i.id()), ['PVTI_1', 'PVTI_2']);

        // 中身に Item がある ProjectV2 で取り直しても、GitHub 側が新しくなっていても、変わらない。
        const items = { edges: [{ node: itemNode('PVTI_2') }, { node: itemNode('PVTI_1') }] };

        sogh.node2projectV2(projectNode({ items }));

        for (const t of [T1, T2]) {
            await withFetch(fakeFetch([page(owner, ['PVTI_1', 'PVTI_2'], { updatedAt: t })]), ()=> sogh[method]('octocat', 3));

            assert.equal(project.core().items, items, t);
            assert.deepEqual(project.items().map(i=> i.id()), ['PVTI_2', 'PVTI_1'], t);
        }
    });

    test(`${method}: 途中のページで失敗したときも、Pool にある ProjectV2 のフィールドは残る`, async ()=> {
        const sogh = new Sogh();
        const fake = fakeFetch([page(owner, ['PVTI_1'], {}, true, 'C1'), GRAPHQL_ERROR]);

        await assert.rejects(withFetch(fake, ()=> sogh[method]('octocat', 3)), (e)=> e.name === 'GitHubError');

        assert.deepEqual(names(sogh.projectV2('PVT_1')), ['Field 1', 'Field 2']);
    });
}

/* ****************************************************************
 * fields() の守り
 * **************************************************************** */

test('fields() は、fields を取っていないとき・null のとき・nodes が無いときは、落ちずに空の配列を返す', ()=> {
    for (const extra of [{}, { fields: null }, { fields: {} }, { fields: { nodes: null } }]) {
        const project = new Sogh().node2projectV2({ __typename: 'ProjectV2', id: 'PVT_1', updatedAt: T1, ...extra });

        assert.deepEqual(project.fields(), [], JSON.stringify(extra));
    }

    // Item の project から作ったモデル。
    assert.deepEqual(new Sogh().node2projectV2Item(itemNode('PVTI_1')).project().fields(), []);
});
