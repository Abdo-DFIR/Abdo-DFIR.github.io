(function () {
  var d = document;
  var root = d.documentElement;
  // Open every page at the top. The browser would otherwise restore the old scroll position
  // on reload or reopen, sometimes after the page has loaded. So restoration is handled here:
  // new visits, links and reloads start at the top, the Back/Forward buttons return to the
  // saved position, and a #section link goes to its section.
  (function () {
    var nav = window.performance && performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
    var key = 'scrollpos:' + location.pathname;
    var target = 0, touched = false, timer;
    try { history.scrollRestoration = 'manual'; } catch (e) {}
    if (!location.hash && nav && nav.type === 'back_forward') {
      try { target = Number(sessionStorage.getItem(key)) || 0; } catch (e) {}
    }
    function go() {
      if (location.hash || touched) return;
      window.scrollTo({ top: target, left: 0, behavior: 'instant' });
    }
    function save() { try { sessionStorage.setItem(key, String(Math.round(window.scrollY))); } catch (e) {} }
    ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach(function (ev) {
      window.addEventListener(ev, function () { touched = true; }, { passive: true, once: true });
    });
    go();
    window.addEventListener('load', function () { go(); requestAnimationFrame(go); setTimeout(go, 300); });
    window.addEventListener('pageshow', function (e) { if (e.persisted) go(); });
    window.addEventListener('pagehide', save);
    window.addEventListener('scroll', function () { clearTimeout(timer); timer = setTimeout(save, 150); }, { passive: true });
  })();

  function $(s, c) { return (c || d).querySelector(s); }
  function $$(s, c) { return Array.prototype.slice.call((c || d).querySelectorAll(s)); }

  var progressFill = $('.scroll-progress span');
  if (progressFill) {
    var progressFrame = 0;
    function updateScrollProgress() {
      progressFrame = 0;
      var scrollable = root.scrollHeight - window.innerHeight;
      var progress = scrollable > 0 ? Math.min(1, Math.max(0, window.scrollY / scrollable)) : 0;
      progressFill.style.transform = 'scaleX(' + progress + ')';
    }
    function scheduleScrollProgress() {
      if (!progressFrame) progressFrame = window.requestAnimationFrame(updateScrollProgress);
    }
    window.addEventListener('scroll', scheduleScrollProgress, { passive: true });
    window.addEventListener('resize', scheduleScrollProgress);
    window.addEventListener('load', scheduleScrollProgress);
    updateScrollProgress();
  }

  var typewriter = $('[data-typewriter]');
  if (typewriter && !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) {
    var characters = Array.from(typewriter.textContent);
    var characterIndex = 0;
    typewriter.textContent = '';
    typewriter.classList.add('is-typing');
    function typeNextCharacter() {
      if (characterIndex === characters.length) {
        typewriter.classList.remove('is-typing');
        return;
      }
      typewriter.textContent += characters[characterIndex++];
      window.setTimeout(typeNextCharacter, 45);
    }
    typeNextCharacter();
  }

  // Theme toggle. The saved choice is applied by a small inline script in <head>.
  var themeBtn = $('#theme');
  if (themeBtn) {
    themeBtn.addEventListener('click', function () {
      var light = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches;
      var cur = root.getAttribute('data-theme') || (light ? 'light' : 'dark');
      var next = cur === 'dark' ? 'light' : 'dark';
      // Remember the visitor's choice. It wins over the device setting and over a host page that sets its own theme.
      if (window.__theme) window.__theme.pref = next;
      root.setAttribute('data-theme', next);
      try { localStorage.setItem('theme', next); } catch (e) {}
      // Fallback when storage is blocked: window.name lasts for this tab across pages.
      try { window.name = (window.name || '').replace(/(^|;)dfir-theme=[a-z]+/g, '') + ';dfir-theme=' + next; } catch (e) {}
    });
  }

  // Mobile menu
  var bar = $('.bar');
  var menuBtn = $('#menu');
  if (bar && menuBtn) {
    menuBtn.addEventListener('click', function () {
      var open = bar.classList.toggle('open');
      menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  }

  // Tag filter and search on index pages
  var items = $$('[data-items] > [data-tags]');
  if (items.length) {
    var chips = $$('[data-filter] .chip');
    var categoryChips = $$('[data-category-filter] [data-category]');
    var multiTag = !!$('.note-topic-list');
    var toolChips = $$('[data-tool-filter] [data-tool]');
    var multiTool = !!$('.investigation-tool-list');
    var categorySelect = $('[data-category-select]');
    var search = $('[data-search]');
    var empty = $('[data-empty]');
    var count = $('[data-count]');
    var resetFilters = $$('[data-reset-filter]');
    function tagsFromUrl() {
      var requested = new URLSearchParams(location.search).getAll('tag');
      var valid = requested.filter(function (value, index) {
        return value !== 'All' && requested.indexOf(value) === index &&
          chips.some(function (chip) { return chip.getAttribute('data-tag') === value; });
      });
      return multiTag ? valid : valid.slice(0, 1);
    }
    function categoryFromUrl() {
      var requested = new URLSearchParams(location.search).get('category');
      return categoryChips.some(function (chip) { return chip.getAttribute('data-category') === requested; }) ? requested : 'All';
    }
    function toolsFromUrl() {
      var requested = new URLSearchParams(location.search).getAll('tool');
      var valid = requested.filter(function (value, index) {
        return value !== 'All' && requested.indexOf(value) === index &&
          toolChips.some(function (chip) { return chip.getAttribute('data-tool') === value; });
      });
      return multiTool ? valid : valid.slice(0, 1);
    }
    function updateUrl() {
      var url = new URL(location.href);
      url.searchParams.delete('tag');
      selectedTags.forEach(function (value) { url.searchParams.append('tag', value); });
      url.searchParams.delete('tool');
      selectedTools.forEach(function (value) { url.searchParams.append('tool', value); });
      if (category === 'All') url.searchParams.delete('category');
      else url.searchParams.set('category', category);
      history.replaceState(null, '', url.pathname + url.search + url.hash);
    }
    var selectedTags = tagsFromUrl();
    var selectedTools = toolsFromUrl();
    var category = categoryFromUrl();
    var query = '';
    function entriesInCategory() {
      return items.filter(function (el) {
        var categories = (el.getAttribute('data-category') || '').split('|');
        return category === 'All' || categories.indexOf(category) !== -1;
      });
    }
    function syncFilterLists() {
      var scopedItems = entriesInCategory();

      chips.forEach(function (c) {
        var value = c.getAttribute('data-tag');
        var count = 0;
        if (value === 'All') {
          count = scopedItems.length;
        } else {
          scopedItems.forEach(function (el) {
            var tags = (el.getAttribute('data-tags') || '').split(',');
            if (tags.indexOf(value) !== -1) count++;
          });
        }
        c.hidden = value !== 'All' && count === 0;
        var countElement = $('.n', c);
        if (countElement) countElement.textContent = count;
      });
      selectedTags = selectedTags.filter(function (value) {
        return chips.some(function (c) {
          return c.getAttribute('data-tag') === value && !c.hidden;
        });
      });

      toolChips.forEach(function (c) {
        var value = c.getAttribute('data-tool');
        var count = 0;
        if (value === 'All') {
          count = scopedItems.length;
        } else {
          scopedItems.forEach(function (el) {
            var tools = (el.getAttribute('data-tools') || '').split(',');
            if (tools.indexOf(value) !== -1) count++;
          });
        }
        c.hidden = value !== 'All' && count === 0;
        var countElement = $('.n', c);
        if (countElement) countElement.textContent = count;
      });
      selectedTools = selectedTools.filter(function (value) {
        return toolChips.some(function (c) {
          return c.getAttribute('data-tool') === value && !c.hidden;
        });
      });
    }
    var apply = function () {
      syncFilterLists();
      updateUrl();
      var shown = 0;
      var q = query.toLowerCase().trim();
      items.forEach(function (el) {
        var tags = (el.getAttribute('data-tags') || '').split(',');
        var tools = (el.getAttribute('data-tools') || '').split(',');
        var okTag = !selectedTags.length || selectedTags.some(function (selected) { return tags.indexOf(selected) !== -1; });
        var okTool = !selectedTools.length || selectedTools.some(function (selected) { return tools.indexOf(selected) !== -1; });
        var categories = (el.getAttribute('data-category') || '').split('|');
        var okCategory = category === 'All' || categories.indexOf(category) !== -1;
        var okQuery = !q || (el.getAttribute('data-text') || '').indexOf(q) !== -1;
        var show = okTag && okTool && okCategory && okQuery;
        el.hidden = !show;
        if (show) shown++;
      });
      if (empty) empty.hidden = shown !== 0;
      if (count) count.textContent = shown + (shown === 1 ? ' entry' : ' entries');
      chips.forEach(function (c) {
        var value = c.getAttribute('data-tag');
        var pressed = value === 'All' ? selectedTags.length === 0 : selectedTags.indexOf(value) !== -1;
        c.setAttribute('aria-pressed', pressed ? 'true' : 'false');
      });
      categoryChips.forEach(function (c) {
        c.setAttribute('aria-pressed', c.getAttribute('data-category') === category ? 'true' : 'false');
      });
      toolChips.forEach(function (c) {
        var value = c.getAttribute('data-tool');
        var pressed = value === 'All' ? selectedTools.length === 0 : selectedTools.indexOf(value) !== -1;
        c.setAttribute('aria-pressed', pressed ? 'true' : 'false');
      });
      if (categorySelect) categorySelect.value = category;
      var hasFilters = !!query.trim() || selectedTags.length > 0 || selectedTools.length > 0 || category !== 'All';
      resetFilters.forEach(function (button) { button.disabled = !hasFilters; });
    };
    chips.forEach(function (c) {
      c.addEventListener('click', function () {
        var value = c.getAttribute('data-tag');
        if (value === 'All') selectedTags = [];
        else if (multiTag) {
          var selectedIndex = selectedTags.indexOf(value);
          if (selectedIndex === -1) selectedTags.push(value);
          else selectedTags.splice(selectedIndex, 1);
        } else {
          selectedTags = selectedTags[0] === value ? [] : [value];
        }
        updateUrl();
        apply();
      });
    });
    categoryChips.forEach(function (c) {
      c.addEventListener('click', function () {
        category = c.getAttribute('data-category');
        updateUrl();
        apply();
      });
    });
    toolChips.forEach(function (c) {
      c.addEventListener('click', function () {
        var value = c.getAttribute('data-tool');
        if (value === 'All') selectedTools = [];
        else if (multiTool) {
          var selectedIndex = selectedTools.indexOf(value);
          if (selectedIndex === -1) selectedTools.push(value);
          else selectedTools.splice(selectedIndex, 1);
        } else {
          selectedTools = selectedTools[0] === value ? [] : [value];
        }
        updateUrl();
        apply();
      });
    });
    if (categorySelect) {
      categorySelect.addEventListener('change', function () {
        category = categorySelect.value;
        updateUrl();
        apply();
      });
    }
    window.addEventListener('popstate', function () {
      selectedTags = tagsFromUrl();
      selectedTools = toolsFromUrl();
      category = categoryFromUrl();
      apply();
    });
    if (search) {
      search.addEventListener('input', function () { query = search.value; apply(); });
    }
    resetFilters.forEach(function (button) {
      button.addEventListener('click', function () {
        selectedTags = [];
        selectedTools = [];
        category = 'All';
        query = '';
        if (search) search.value = '';
        apply();
      });
    });
    apply();
  }

  // Copy buttons (code blocks and the email address)
  function copyText(text, btn) {
    var label = btn.textContent;
    function done(ok) {
      btn.textContent = ok ? 'Copied' : 'Press Ctrl+C';
      setTimeout(function () { btn.textContent = label; }, 1600);
    }
    function fallback() {
      var ta = d.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      d.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = d.execCommand('copy'); } catch (e) {}
      d.body.removeChild(ta);
      done(ok);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, fallback);
    } else {
      fallback();
    }
  }
  $$('.code .copy').forEach(function (b) {
    b.addEventListener('click', function () {
      var pre = $('pre', b.closest('.code')).cloneNode(true);
      $$('.p', pre).forEach(function (n) { n.remove(); });
      copyText(pre.textContent.replace(/\s+$/, ''), b);
    });
  });
  $$('[data-copy]').forEach(function (b) {
    b.addEventListener('click', function () { copyText(b.getAttribute('data-copy'), b); });
  });

  // Open article images in a modal viewer.
  var articleImages = $$('.prose figure img');
  if (articleImages.length && typeof HTMLDialogElement !== 'undefined') {
    var imageViewer = d.createElement('dialog');
    imageViewer.className = 'image-viewer';
    imageViewer.setAttribute('aria-label', 'Image viewer');
    var viewerHeader = d.createElement('div');
    viewerHeader.className = 'image-viewer-header';
    var viewerCaption = d.createElement('p');
    viewerCaption.className = 'image-viewer-caption';
    var viewerClose = d.createElement('button');
    viewerClose.type = 'button';
    viewerClose.className = 'image-viewer-close';
    viewerClose.setAttribute('aria-label', 'Close image viewer');
    viewerClose.textContent = 'Close';
    var viewerImage = d.createElement('img');
    var viewerScrollX = 0;
    var viewerScrollY = 0;
    viewerHeader.appendChild(viewerCaption);
    viewerHeader.appendChild(viewerClose);
    imageViewer.appendChild(viewerHeader);
    imageViewer.appendChild(viewerImage);
    d.body.appendChild(imageViewer);

    function openImage(img) {
      viewerScrollX = window.scrollX;
      viewerScrollY = window.scrollY;
      viewerImage.src = img.currentSrc || img.src;
      viewerImage.alt = img.alt;
      var caption = $('figcaption', img.closest('figure'));
      viewerCaption.textContent = caption ? caption.textContent : img.alt;
      imageViewer.showModal();
      window.requestAnimationFrame(function () {
        window.scrollTo({ left: viewerScrollX, top: viewerScrollY, behavior: 'instant' });
      });
    }

    articleImages.forEach(function (img) {
      img.tabIndex = 0;
      img.setAttribute('role', 'button');
      img.setAttribute('aria-label', img.alt ? 'View image: ' + img.alt : 'View image enlarged');
      if (!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) {
        img.addEventListener('mousemove', function (event) {
          var rect = img.getBoundingClientRect();
          var x = Math.max(0, Math.min(100, ((event.clientX - rect.left) / rect.width) * 100));
          var y = Math.max(0, Math.min(100, ((event.clientY - rect.top) / rect.height) * 100));
          img.style.transformOrigin = x + '% ' + y + '%';
        });
        img.addEventListener('mouseleave', function () {
          img.style.transformOrigin = 'center';
        });
      }
      img.addEventListener('click', function () { openImage(img); });
      img.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          openImage(img);
        }
      });
    });

    viewerClose.addEventListener('click', function () { imageViewer.close(); });
    imageViewer.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        imageViewer.close();
      }
    });
    imageViewer.addEventListener('click', function (event) {
      if (event.target === imageViewer) imageViewer.close();
    });
    imageViewer.addEventListener('close', function () {
      viewerImage.removeAttribute('src');
      window.scrollTo({ left: viewerScrollX, top: viewerScrollY, behavior: 'instant' });
    });
  }

  // Table of contents: highlight the section being read
  var links = $$('.toc a');
  if (links.length) {
    var heads = links.map(function (a) { return d.getElementById(a.getAttribute('href').slice(1)); });
    var spy = function () {
      var y = window.scrollY + 120;
      var cur = 0;
      heads.forEach(function (h, i) {
        if (h && h.getBoundingClientRect().top + window.scrollY <= y) cur = i;
      });
      links.forEach(function (a, i) { a.classList.toggle('on', i === cur); });
    };
    window.addEventListener('scroll', spy, { passive: true });
    spy();
  }
})();
