const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:/Users/Mukeshram/.gemini/antigravity/brain/431a495a-e9ab-49b2-b0ce-3aefc316a879';
const APP_DIR = path.resolve(__dirname, '../app');

// Find actual CSS bundles in dist
const distAssets = fs.readdirSync(path.join(APP_DIR, 'dist/assets'));
const mainCss = distAssets.find(f => f.startsWith('index-') && f.endsWith('.css'));
const exploreCss = distAssets.find(f => f.startsWith('ExplorePage-') && f.endsWith('.css'));

console.log('Using CSS files:', mainCss, exploreCss);

const htmlTemplate = (content, nav) => `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>NestMate Redesign Verification</title>
  <link rel="stylesheet" href="file:///${APP_DIR.replace(/\\/g, '/')}/dist/assets/${mainCss}">
  <link rel="stylesheet" href="file:///${APP_DIR.replace(/\\/g, '/')}/dist/assets/${exploreCss}">
  <style>
    body { margin: 0; padding: 0; background: var(--bg, #f8f9fa); font-family: Inter, system-ui, -apple-system, sans-serif; }
    .app { min-height: 100vh; display: flex; flex-direction: column; }
    .pg { flex: 1; padding: 16px; max-width: 1200px; margin: 0 auto; width: 100%; box-sizing: border-box; }
    @media (max-width: 640px) { .pg { padding: 12px; } }
  </style>
</head>
<body>
  <div class="nm-explore-root" data-nav="${nav}">
    <div class="app">
      <main class="pg">
        ${content}
      </main>
      <!-- Bottom nav for mobile -->
      <nav class="bb" id="bb">
        <button class="nv" data-n="explore" aria-current="${nav === 'explore'}">
          <span class="ic"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="m16.2 7.8-2 6.4-6.4 2 2-6.4z"/></svg></span>
          <span class="nv-lbl">Explore</span>
        </button>
        <button class="nv" data-n="saved" aria-current="${nav === 'saved'}">
          <span class="ic"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg></span>
          <span class="nv-lbl">Saved</span>
        </button>
        <button class="nv" data-n="post" aria-label="Post a room">
          <span class="fab"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 5v14M5 12h14"/></svg></span>
          <span class="nv-lbl">Post</span>
        </button>
        <button class="nv" data-n="messages" aria-current="${nav === 'messages'}">
          <span class="ic"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg></span>
          <span class="nv-lbl">Inbox</span>
        </button>
        <button class="nv" data-n="listings" aria-current="${nav === 'listings' || nav === 'applicants'}">
          <span class="ic"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg></span>
          <span class="nv-lbl">My listings</span>
        </button>
      </nav>
    </div>
  </div>
</body>
</html>`;

// 1. My Listings markup (matching exactly exploreEngine.js mlf() output for 1 listing)
const myListingsHtml = `
<div class="lw ml-shell ml-single-shell">
  <div class="ml-header-section">
    <div class="ml-header-text">
      <h1 class="ml-title" style="margin:0">My listings</h1>
      <div class="ml-subtitle">Manage your rooms, view applicants and track occupancy</div>
    </div>
    <div class="ml-header-actions">
      <button type="button" class="ml-btn-post-desktop" data-open-post="1">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 5v14M5 12h14"/></svg>
        <span>+ Post a room</span>
      </button>
    </div>
  </div>

  <!-- Slim Summary Strip -->
  <div class="ml-summary-strip" role="region" aria-label="Listings summary">
    <button type="button" class="ml-summary-chip active" data-lt="1">
      <span class="ml-summary-dot dot-active"></span>
      <span class="ml-summary-text"><b>1</b> active</span>
    </button>
    <span class="ml-summary-sep">·</span>
    <button type="button" class="ml-summary-chip" data-lt="new">
      <span class="ml-summary-dot dot-new"></span>
      <span class="ml-summary-text"><b>1</b> new applicant</span>
    </button>
    <span class="ml-summary-sep">·</span>
    <button type="button" class="ml-summary-chip" data-lt="sl">
      <span class="ml-summary-text"><b>0</b> shortlisted</span>
    </button>
  </div>

  <!-- Single Column Centered Layout (680px max-width) -->
  <div class="ml-single-column">
    <article class="ml-hero-card ml-compact-card" data-listing-id="sunny_flat_01">
      <div class="ml-compact-thumb" role="button" tabindex="0" aria-label="View applicants for Sunny Private Flat">
        <img src="https://images.unsplash.com/photo-1522771739844-6a9f6d5f14af?w=400" alt="Sunny Private Flat" class="ml-compact-thumb-img">
        <span class="ml-status-dot dot-active" title="Active"></span>
      </div>
      <div class="ml-compact-info" role="button" tabindex="0" aria-label="View applicants for Sunny Private Flat">
        <div class="ml-compact-title-row">
          <h3 class="ml-compact-title" title="Sunny Private Flat">Sunny Private Flat</h3>
        </div>
        <div class="ml-compact-sub">
          <span class="ml-compact-loc">Anna Nagar</span>
          <span class="ml-compact-sep">·</span>
          <span class="ml-compact-rent">₹14,000/mo</span>
        </div>
        <div class="ml-compact-meta">
          <span class="ml-status-indicator dot-active"></span>
          <span class="ml-compact-status-name">Active</span>
          <span class="ml-compact-sep">·</span>
          <span class="ml-compact-app-txt">1 applicant</span>
          <span class="ml-compact-new-dot" title="1 new applicant">1 new</span>
        </div>
      </div>
      <div class="ml-compact-actions">
        <button type="button" class="ml-btn-compact-pri">Applicants (1)</button>
        <div class="ml-overflow-wrap">
          <button type="button" class="ml-btn-icon" aria-label="More options" title="More options">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>
          </button>
        </div>
      </div>
    </article>

    <!-- Small Tip Card -->
    <div class="ml-tip-card">
      <div class="ml-tip-icon">💡</div>
      <div class="ml-tip-body">
        <b class="ml-tip-title">Share your listing to get more applicants</b>
        <p class="ml-tip-desc">Rooms shared on WhatsApp or social networks get 3x more responses from verified seekers.</p>
      </div>
      <button type="button" class="ml-tip-share-btn">Share link</button>
    </div>
  </div>
</div>
`;

// 2. Applicants markup (matching exactly exploreEngine.js apl() output)
const applicantsHtml = `
<div class="lw ap-shell">
  <div class="ap-left-col">
    <!-- Slim Sticky Header (Back + Thumb + Title/Rent/Loc + Status + Filter) -->
    <header class="ap-slim-header" role="banner">
      <div class="ap-hdr-left">
        <button type="button" class="ap-back-btn" aria-label="Back to My listings">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4"><path d="m15 18-6-6 6-6"/></svg>
        </button>
        <div class="ap-hdr-thumb">
          <img src="https://images.unsplash.com/photo-1522771739844-6a9f6d5f14af?w=100" alt="" class="ap-hdr-thumb-img">
        </div>
        <div class="ap-hdr-meta">
          <h1 class="ap-hdr-title">Sunny Private Flat</h1>
          <div class="ap-hdr-sub">
            <span class="ap-hdr-rent">₹14,000 / mo</span>
            <span class="ap-hdr-sep">·</span>
            <span class="ap-hdr-loc">Anna Nagar</span>
          </div>
        </div>
      </div>
      <div class="ap-hdr-right">
        <span class="stp st-Active">Active</span>
        <button type="button" class="ap-hdr-icon-btn" aria-label="Filter and sort applicants" title="Filter & Sort">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M4 6h16M7 12h10m-7 6h4"/></svg>
        </button>
      </div>
    </header>

    <!-- Segmented Horizontally Scrollable Stage Tabs with live counts -->
    <div class="ap-stage-dock-v2">
      <div class="ap-stage-scroller" role="tablist" aria-label="Applicant stages">
        <button type="button" class="ap-stage-chip active" role="tab">
          <span class="ap-stage-label">New</span>
          <i class="ap-stage-cnt">1</i>
        </button>
        <button type="button" class="ap-stage-chip" role="tab">
          <span class="ap-stage-label">Shortlisted</span>
          <i class="ap-stage-cnt">0</i>
        </button>
        <button type="button" class="ap-stage-chip" role="tab">
          <span class="ap-stage-label">Selected</span>
          <i class="ap-stage-cnt">0</i>
        </button>
        <button type="button" class="ap-stage-chip" role="tab">
          <span class="ap-stage-label">Declined</span>
          <i class="ap-stage-cnt">0</i>
        </button>
        <button type="button" class="ap-stage-chip" role="tab">
          <span class="ap-stage-label">All</span>
          <i class="ap-stage-cnt">1</i>
        </button>
      </div>
    </div>

    <!-- Cards List -->
    <div class="apg ap-cards-list">
      <article class="card rm apc active-focus" data-r="0" tabindex="0" role="article" aria-label="Applicant Mr Mukesh Ram">
        <div class="apc-card-body" role="button" tabindex="0">
          <!-- Row 1: 44px Avatar + Verified Badge + Name + New dot + Match Pill -->
          <div class="apc-row-1">
            <div class="apc-av-wrap">
              <div class="av2">
                <span class="ph" style="background:#4a6fa5">MR</span>
                <span class="vb" title="Verified ID">
                  <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>
                </span>
              </div>
            </div>
            <div class="apc-info-col">
              <div class="apc-name-line">
                <b class="apc-name">Mr Mukesh Ram</b>
                <span class="ap-new-dot" title="New applicant"></span>
              </div>
              <!-- Row 2: Headline role & locality -->
              <div class="apc-headline">Software Engineer · Anna Nagar</div>
            </div>
            <div class="apc-match-wrap match-mid">
              <span class="mc" title="Profile match score">
                <button type="button" style="border:none;background:none;cursor:pointer;padding:0;font:inherit;color:inherit;display:inline-flex;align-items:center">
                  <i style="--m:79"></i>79% match
                </button>
              </span>
            </div>
          </div>

          <!-- Row 3: Plain budget & move-in text + up to 2 chips (STRICTLY NO DUPLICATION) -->
          <div class="apc-row-3">
            <div class="apc-meta-plain">
              <span class="apc-budget-val">₹15,000</span>
              <span class="apc-sep">·</span>
              <span class="apc-move-val">Move in now</span>
            </div>
            <div class="apc-chips-strip">
              <span class="apc-chip chip-ok">Fits budget</span>
              <span class="apc-chip chip-neutral">Non-smoker</span>
            </div>
          </div>
        </div>

        <!-- Row 4: Actions Bar (Message + 3 Circular Icon Buttons) -->
        <div class="apc-actions-bar">
          <button type="button" class="apc-btn-msg" aria-label="Message Mr Mukesh Ram">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
            <em>Message</em>
          </button>
          <div class="apc-icon-btns">
            <button type="button" class="apc-icon-btn apc-btn-star" aria-label="Shortlist applicant" title="Shortlist">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
            </button>
            <button type="button" class="apc-icon-btn apc-btn-select" aria-label="Select applicant" title="Select">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>
            </button>
            <button type="button" class="apc-icon-btn apc-btn-decline" aria-label="Decline applicant" title="Decline">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
        </div>
      </article>
    </div>

    <!-- 1-applicant hint card -->
    <div class="ap-hint-card">
      <div class="ap-hint-icon">💡</div>
      <div class="ap-hint-body">
        <b>Share your listing to get more applicants</b>
        <p>Share your room listing link on WhatsApp or flatmate groups to find compatible seekers faster.</p>
      </div>
      <button type="button" class="ap-hint-share-btn">Share link</button>
    </div>
  </div>

  <!-- Desktop Right Column: Sticky Candidate Detail Card (shown >= 1024px) -->
  <aside class="ap-right-col">
    <div class="ap-detail-card">
      <div class="ap-dtl-header">
        <div class="apc-av-wrap" style="width:64px;height:64px">
          <div class="av2" style="width:64px;height:64px;font-size:24px">
            <span class="ph" style="background:#4a6fa5">MR</span>
            <span class="vb" title="Verified ID" style="width:20px;height:20px">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>
            </span>
          </div>
        </div>
        <div style="flex:1;min-width:0">
          <h2 style="font-size:18px;font-weight:800;margin:0 0 4px">Mr Mukesh Ram</h2>
          <div style="font-size:13.5px;color:var(--ink2)">Software Engineer · Anna Nagar</div>
          <div style="margin-top:6px;display:flex;align-items:center;gap:8px">
            <span class="mc match-mid" style="padding:2px 8px;border-radius:999px;font-size:12px;font-weight:700">79% match</span>
            <span class="apc-chip chip-ver">Verified Host Safe</span>
          </div>
        </div>
      </div>

      <div style="margin-top:20px;display:grid;grid-template-columns:1fr 1fr;gap:12px;padding:12px;background:var(--sunk);border-radius:12px">
        <div><small style="color:var(--ink2);display:block">Max Budget</small><b>₹15,000 / mo</b></div>
        <div><small style="color:var(--ink2);display:block">Target Move-in</small><b>Move in now</b></div>
        <div><small style="color:var(--ink2);display:block">Smoking</small><b>Non-smoker</b></div>
        <div><small style="color:var(--ink2);display:block">Diet</small><b>Vegetarian</b></div>
      </div>

      <div style="margin-top:20px;display:flex;gap:10px">
        <button type="button" class="apc-btn-msg" style="flex:1;height:42px;justify-content:center">Message Applicant</button>
        <button type="button" class="ml-btn ml-btn-secondary" style="height:42px;padding:0 16px">View Profile</button>
      </div>
    </div>
  </aside>
</div>
`;

async function main() {
  const browser = await chromium.launch();

  const fileListings = path.join(__dirname, 'temp_listings.html');
  const fileApplicants = path.join(__dirname, 'temp_applicants.html');

  fs.writeFileSync(fileListings, htmlTemplate(myListingsHtml, 'listings'));
  fs.writeFileSync(fileApplicants, htmlTemplate(applicantsHtml, 'applicants'));

  const viewports = [
    { name: 'mobile_390', width: 390, height: 844, isMobile: true, hasTouch: true },
    { name: 'tablet_768', width: 768, height: 1024, isMobile: false, hasTouch: false },
    { name: 'desktop_1440', width: 1440, height: 900, isMobile: false, hasTouch: false },
  ];

  for (const vp of viewports) {
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      isMobile: vp.isMobile,
      hasTouch: vp.hasTouch,
    });
    const page = await context.newPage();

    // 1. My Listings
    await page.goto('file:///' + fileListings.replace(/\\/g, '/'), { waitUntil: 'load' });
    await page.waitForTimeout(500);
    const listingsShotPath = path.join(ARTIFACT_DIR, `redesign_my_listings_${vp.name}.png`);
    await page.screenshot({ path: listingsShotPath, fullPage: false });
    console.log('Saved:', listingsShotPath);

    // 2. Applicants
    await page.goto('file:///' + fileApplicants.replace(/\\/g, '/'), { waitUntil: 'load' });
    await page.waitForTimeout(500);
    const applicantsShotPath = path.join(ARTIFACT_DIR, `redesign_applicants_${vp.name}.png`);
    await page.screenshot({ path: applicantsShotPath, fullPage: false });
    console.log('Saved:', applicantsShotPath);

    await context.close();
  }

  // Cleanup temp files
  try { fs.unlinkSync(fileListings); } catch (_) {}
  try { fs.unlinkSync(fileApplicants); } catch (_) {}

  await browser.close();
  console.log('All screenshots generated successfully!');
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
