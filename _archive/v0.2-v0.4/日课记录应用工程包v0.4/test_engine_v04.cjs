const assert = require('node:assert/strict');
const fs = require('node:fs');
const {projectSequential, compareHistory, chapterVisitCounts, findAnchorConflicts} = require('./js/sequential_engine_v04.js');
const vectors=JSON.parse(fs.readFileSync('./统计引擎_验收向量_v0.4.json','utf8'));
let checks=0;
for (const c of vectors.sequentialCases){
 const dates=c.given.dailyCounts.map((quantity,i)=>({date:`2026-11-${String(i+1).padStart(2,'0')}`,quantity}));
 const res=projectSequential(c.given.chapterCount,{completedBooks:c.given.baselineBooks,progressChapters:c.given.baselineProgress},dates);
 for (const [key,val] of Object.entries(c.expected)){
   const mapped={completeBooks:res.totalBooks,progressChapters:res.progressChapters,nextChapter:res.nextChapter,newBooks:res.newBooksDuringApp};
   assert.equal(mapped[key],val,`${c.id}: ${key}`); checks++;
 }
}
const h=vectors.historyImpactCase;
const impact=compareHistory(h.chapterCount,{completedBooks:h.baselineBooks,progressChapters:h.baselineProgress},h.before.map(x=>({date:x.date,quantity:x.quantity})),h.after.map(x=>({date:x.date,quantity:x.quantity})),h.change.date);
assert.equal(impact.before.totalBooks,h.expected.completeBooksBefore);checks++;
assert.equal(impact.after.totalBooks,h.expected.completeBooksAfter);checks++;
assert.equal(impact.requiresReaffirmation,h.expected.needsExplicitConfirmation);checks++;
assert.equal(impact.changedDays.length,3);checks++;
assert.deepEqual(impact.after.days.map(x=>x.chapterPreview),h.after.map(x=>x.inferredChapters));checks++;
const visits=chapterVisitCounts(8,projectSequential(8,{completedBooks:0,progressChapters:0},[{date:'2026-11-05',quantity:20}]));
assert.deepEqual(visits,[3,3,3,3,2,2,2,2]);checks++;
assert.throws(()=>projectSequential(8,{completedBooks:0,progressChapters:0},[{date:'2026-11-02',quantity:1},{date:'2026-11-02',quantity:2}]));checks++;
assert.throws(()=>projectSequential(8,{completedBooks:0,progressChapters:8},[]));checks++;
assert.throws(()=>projectSequential(8,{completedBooks:0,progressChapters:0},[{date:'2026-11-05',quantity:0}]));checks++;
assert.throws(()=>projectSequential(0,{completedBooks:0,progressChapters:0},[]));checks++;
const inconsistent=findAnchorConflicts(impact.after,[{date:'2026-11-03',quantity:1,confirmedStart:6},{date:'2026-11-04',quantity:1,confirmedStart:7}]);
assert.equal(inconsistent.length,2);checks++;
console.log(`PASS: ${checks} engine assertions (including ${vectors.sequentialCases.length} golden cases, 1 history correction, chapter breakdown, bad inputs).`);
