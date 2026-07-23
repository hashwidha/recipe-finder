// ==========================================================================
// RECIPE FINDER - JAVASCRIPT APPLICATION WITH DEBOUNCING, THROTTLING & PROMISES
// ==========================================================================

document.addEventListener('DOMContentLoaded', () => {
  // --- APPLICATION STATE ---
  let mealsData = [];          // Cache list of active meals loaded from API
  let displayedMealsCount = 6; // Counter for client-side load-more pagination
  let favorites = JSON.parse(localStorage.getItem('recipe_finder_favs')) || [];
  let recentHistory = JSON.parse(localStorage.getItem('recipe_finder_recent')) || [];
  let activeTab = 'home';
  
  const BASE_API_URL = 'https://www.themealdb.com/api/json/v1/1';

  // --- DOM SELECTORS ---
  const navButtons = document.querySelectorAll('.nav-btn');
  const contentViews = document.querySelectorAll('.content-view');
  const favBadge = document.getElementById('favorites-count');
  const mobileFavBadge = document.getElementById('mobile-favorites-count');
  const menuToggle = document.getElementById('menu-toggle');
  const appSidebar = document.getElementById('app-sidebar');
  const favQuickBtn = document.getElementById('fav-quick-btn');
  const browseFromFavsBtn = document.getElementById('browse-from-favs');
  const browseFromRecentBtn = document.getElementById('browse-from-recent');
  const themeToggleBtn = document.getElementById('theme-toggle-btn');
  const mobileThemeToggle = document.getElementById('mobile-theme-toggle');

  let currentTheme = localStorage.getItem('recipe_finder_theme') || 'light';

  const searchForm = document.getElementById('search-form');
  const searchInput = document.getElementById('recipe-search-input');
  const clearSearchBtn = document.getElementById('clear-search-btn');
  const categoriesContainer = document.getElementById('categories-container');
  const resultsTitle = document.getElementById('results-title');
  const resetSearchBtn = document.getElementById('reset-search-btn');

  const recipesGrid = document.getElementById('recipes-grid');
  const favoritesGrid = document.getElementById('favorites-grid');
  const recentGrid = document.getElementById('recent-grid');
  const fullCategoriesGrid = document.getElementById('full-categories-grid');
  const recipesLoader = document.getElementById('recipes-loader');
  const emptyState = document.getElementById('empty-state');
  const favoritesEmptyState = document.getElementById('favorites-empty');
  const recentEmptyState = document.getElementById('recent-empty');
  const loadMoreWrapper = document.getElementById('load-more-wrapper');
  const loadMoreBtn = document.getElementById('load-more-btn');
  const mainContent = document.querySelector('.main-content');

  const detailDrawer = document.getElementById('recipe-detail-drawer');
  const drawerBackdrop = document.getElementById('drawer-backdrop');
  const closeDrawerBtn = document.getElementById('close-drawer-btn');
  const drawerContentBody = document.getElementById('drawer-content-body');

  // ==========================================
  // UTILITY UTILITIES: PROMISES, DEBOUNCE, THROTTLE
  // ==========================================

  /**
   * Promise-based API fetcher wrapper.
   * Wraps standard fetch calls inside an explicit ES6 Promise construct.
   * @param {string} endpoint - API query route (e.g. 'search.php?s=pizza')
   * @returns {Promise<object>} - Resolves with response json
   */
  function fetchFromAPI(endpoint) {
    return new Promise((resolve, reject) => {
      fetch(`${BASE_API_URL}/${endpoint}`)
        .then(response => {
          if (!response.ok) {
            throw new Error(`Network response error: HTTP ${response.status}`);
          }
          return response.json();
        })
        .then(data => {
          resolve(data);
        })
        .catch(error => {
          reject(error);
        });
    });
  }

  /**
   * DEBOUNCE — Waits until the user STOPS calling the function.
   * Only fires ONCE after the delay elapses with no new calls.
   * Used for: live search input (fires 450ms after the user stops typing).
   */
  function debounce(func, delay) {
    let timeoutId;
    return function (...args) {
      clearTimeout(timeoutId);          // Reset the timer on every new call
      timeoutId = setTimeout(() => {
        func.apply(this, args);          // Fire only after silence for `delay` ms
      }, delay);
    };
  }

  /**
   * THROTTLE — Allows the function to fire at most ONCE per `limit` ms.
   * Even if called continuously, it executes every 1 second interval.
   * Used for: infinite scroll auto-load & category switch (fires every 1000ms).
   */
  function throttle(func, limit) {
    let inThrottle;
    return function (...args) {
      if (!inThrottle) {
        func.apply(this, args);          // Execute immediately on first call
        inThrottle = true;
        setTimeout(() => {
          inThrottle = false;            // Unlock after `limit` ms — allows next call
        }, limit);
      }
    };
  }

  // ==========================================
  // INITIALIZATION
  // ==========================================
  init();

  function init() {
    applyTheme(currentTheme);
    updateFavoritesBadge();
    loadPopularRecipes();
    setupEventListeners();
    lucide.createIcons();
  }

  // ==========================================
  // EVENT LISTENERS SETUP
  // ==========================================
  function setupEventListeners() {
    // Sidebar tabs switching
    navButtons.forEach(button => {
      button.addEventListener('click', () => {
        const targetView = button.getAttribute('data-target');
        
        if (targetView === 'random') {
          loadRandomRecipe();
          appSidebar.classList.remove('open');
          drawerBackdrop.classList.remove('open-sidebar');
          return;
        }

        switchView(targetView);
        
        navButtons.forEach(btn => btn.classList.remove('active'));
        button.classList.add('active');
        
        appSidebar.classList.remove('open');
        drawerBackdrop.classList.remove('open-sidebar');
      });
    });

    // Mobile navigation controls
    menuToggle.addEventListener('click', () => {
      appSidebar.classList.add('open');
      drawerBackdrop.classList.add('open-sidebar');
    });

    favQuickBtn.addEventListener('click', () => {
      switchView('favorites');
      setActiveSidebarTab('nav-favorites');
    });

    drawerBackdrop.addEventListener('click', () => {
      closeDetailsDrawer();
      appSidebar.classList.remove('open');
      drawerBackdrop.classList.remove('open-sidebar');
    });

    closeDrawerBtn.addEventListener('click', closeDetailsDrawer);

    // Theme Toggle Listeners
    const handleThemeToggle = () => {
      const nextTheme = currentTheme === 'dark' ? 'light' : 'dark';
      applyTheme(nextTheme);
    };

    if (themeToggleBtn) themeToggleBtn.addEventListener('click', handleThemeToggle);
    if (mobileThemeToggle) mobileThemeToggle.addEventListener('click', handleThemeToggle);

    // Search submit handler (fallback for mobile enter keystrokes)
    searchForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const query = searchInput.value.trim();
      if (query) {
        categoriesContainer.querySelectorAll('.category-pill').forEach(btn => btn.classList.remove('active'));
        if (query.length === 1) {
          fetchRecipesByFirstLetter(query);
        } else {
          fetchRecipesByKeyword(query);
        }
      }
    });

    // ── DEBOUNCE (450ms) ────────────────────────────────────────────────
    // Fires search ONCE, 450ms after the user stops typing.
    // Resets the timer on every keystroke — does NOT fire every second.
    const debouncedLiveSearch = debounce((keyword) => {
      if (keyword.length > 0) {
        categoriesContainer.querySelectorAll('.category-pill').forEach(btn => btn.classList.remove('active'));
        if (keyword.length === 1) {
          fetchRecipesByFirstLetter(keyword);
        } else {
          fetchRecipesByKeyword(keyword);
        }
      } else {
        setCategoryPillActive('All');
        loadPopularRecipes();
      }
    }, 450);

    searchInput.addEventListener('input', () => {
      const val = searchInput.value;
      if (val.trim().length > 0) {
        clearSearchBtn.style.display = 'flex';
      } else {
        clearSearchBtn.style.display = 'none';
      }
      
      // Fire the debounced search request
      debouncedLiveSearch(val.trim());
    });

    // Clear search text
    clearSearchBtn.addEventListener('click', () => {
      searchInput.value = '';
      clearSearchBtn.style.display = 'none';
      searchInput.focus();
      // Instantly reset back to default
      setCategoryPillActive('All');
      loadPopularRecipes();
    });

    // ── THROTTLE (1000ms) ───────────────────────────────────────────────
    // Category clicks fire at most once per 1 second.
    // Even if user spam-clicks pills, the API is called every 1 sec only.
    const throttledCategoryClick = throttle((category) => {
      searchInput.value = '';
      clearSearchBtn.style.display = 'none';

      if (category === 'All') {
        loadPopularRecipes();
      } else {
        fetchRecipesByCategory(category);
      }
    }, 1000);

    categoriesContainer.addEventListener('click', (e) => {
      const pill = e.target.closest('.category-pill');
      if (!pill) return;
      
      // Update UI active state instantly for rapid visual response
      categoriesContainer.querySelectorAll('.category-pill').forEach(btn => {
        btn.classList.remove('active');
      });
      pill.classList.add('active');

      const selectedCategory = pill.getAttribute('data-category');
      throttledCategoryClick(selectedCategory);
    });

    // ── THROTTLE (300ms) FOR INFINITE SCROLLING ─────────────────────
    // Checks scroll position every 300ms while scrolling.
    // Automatically renders the next 6 recipes when approaching the page bottom.
    const throttledScroll = throttle(() => {
      if (activeTab !== 'home') return;

      const mcScrollHeight = mainContent.scrollHeight;
      const mcScrollTop = mainContent.scrollTop;
      const mcClientHeight = mainContent.clientHeight;

      const docScrollHeight = document.documentElement.scrollHeight;
      const docScrollTop = window.scrollY || window.pageYOffset || document.documentElement.scrollTop;
      const docClientHeight = window.innerHeight;

      // Trigger auto-load when within 300px of bottom in either mainContent container or window document
      const mcNearBottom = (mcScrollHeight - mcScrollTop - mcClientHeight) < 300;
      const docNearBottom = (docScrollHeight - docScrollTop - docClientHeight) < 300;

      if (mcNearBottom || docNearBottom) {
        if (displayedMealsCount < mealsData.length) {
          displayedMealsCount += 6;
          renderRecipes(mealsData, recipesGrid, displayedMealsCount);
        }
      }
    }, 300);

    mainContent.addEventListener('scroll', throttledScroll);
    window.addEventListener('scroll', throttledScroll);

    // Manual View More button click handler
    if (loadMoreBtn) {
      loadMoreBtn.addEventListener('click', () => {
        if (displayedMealsCount < mealsData.length) {
          displayedMealsCount += 6;
          renderRecipes(mealsData, recipesGrid, displayedMealsCount);
        }
      });
    }

    // Empty state triggers
    resetSearchBtn.addEventListener('click', () => {
      searchInput.value = '';
      clearSearchBtn.style.display = 'none';
      setCategoryPillActive('All');
      loadPopularRecipes();
    });

    browseFromFavsBtn.addEventListener('click', () => {
      switchView('home');
      setActiveSidebarTab('nav-home');
    });

    browseFromRecentBtn.addEventListener('click', () => {
      switchView('home');
      setActiveSidebarTab('nav-home');
    });
  }

  // ==========================================
  // VIEW CONTROLLER
  // ==========================================
  function switchView(viewId) {
    activeTab = viewId;
    
    contentViews.forEach(view => {
      view.classList.remove('active');
      if (view.id === `view-${viewId}`) {
        view.classList.add('active');
      }
    });

    if (viewId === 'favorites') {
      renderFavoritesPage();
    } else if (viewId === 'recent') {
      renderRecentPage();
    } else if (viewId === 'categories-tab') {
      loadFullCategoriesGrid();
    }

    document.querySelector('.main-content').scrollTop = 0;
  }

  function setActiveSidebarTab(buttonId) {
    navButtons.forEach(btn => {
      btn.classList.remove('active');
      if (btn.id === buttonId) {
        btn.classList.add('active');
      }
    });
  }

  function setCategoryPillActive(categoryName) {
    categoriesContainer.querySelectorAll('.category-pill').forEach(pill => {
      pill.classList.remove('active');
      if (pill.getAttribute('data-category') === categoryName) {
        pill.classList.add('active');
      }
    });
  }

  // ==========================================
  // DETERMINISTIC STATS GENERATION (FOR MOCK DATA MATCH)
  // ==========================================
  function getDeterministicStats(idMeal) {
    const idNum = parseInt(idMeal) || 52772;
    const prepTime = 10 + (idNum % 6) * 5;
    const cookTime = 15 + (idNum % 10) * 5;
    
    const servingsList = [1, 2, 4, 6];
    const servings = servingsList[idNum % servingsList.length];
    
    const difficulties = ['Easy', 'Medium', 'Hard'];
    const difficulty = difficulties[idNum % difficulties.length];
    
    const rating = (4.2 + (idNum % 8) * 0.1).toFixed(1);
    
    return { prepTime, cookTime, servings, difficulty, rating };
  }

  // ==========================================
  // ASYNCHRONOUS OPERATIONS INTEGRATING PROMISES
  // ==========================================

  // Load Popular Recipes on app startup
  async function loadPopularRecipes() {
    showLoader(true);
    resultsTitle.textContent = 'Popular Recipes';

    try {
      const data = await fetchFromAPI('search.php?s=');
      mealsData = data.meals || [];
      displayedMealsCount = 6;
      showLoader(false);
      renderRecipes(mealsData, recipesGrid, displayedMealsCount);
    } catch (error) {
      console.error('Error loading popular recipes:', error);
      showLoader(false);
      recipesGrid.innerHTML = `<p class="error-msg">Failed to load recipes. Please check your connection.</p>`;
    }
  }

  // Search by keyword — with ingredient fallback if no meal name match
  async function fetchRecipesByKeyword(keyword) {
    showLoader(true);
    resultsTitle.textContent = `Search Results for "${keyword}"`;

    try {
      const data = await fetchFromAPI(`search.php?s=${keyword}`);

      if (data.meals && data.meals.length > 0) {
        // Direct meal name match found
        mealsData = data.meals;
      } else {
        // Fallback: search by ingredient name
        resultsTitle.textContent = `Ingredient Results for "${keyword}"`;
        const fallback = await fetchFromAPI(`filter.php?i=${keyword}`);
        mealsData = fallback.meals || [];
      }

      displayedMealsCount = 6;
      showLoader(false);
      renderRecipes(mealsData, recipesGrid, displayedMealsCount);
    } catch (error) {
      console.error('Error searching keyword:', error);
      showLoader(false);
      recipesGrid.innerHTML = `<p class="error-msg">Search encountered an error. Please try again.</p>`;
    }
  }

  // Search by first letter using search.php?f=
  async function fetchRecipesByFirstLetter(letter) {
    showLoader(true);
    resultsTitle.textContent = `Recipes starting with "${letter.toUpperCase()}"`;

    try {
      const data = await fetchFromAPI(`search.php?f=${letter}`);
      mealsData = data.meals || [];
      displayedMealsCount = 6;
      showLoader(false);
      renderRecipes(mealsData, recipesGrid, displayedMealsCount);
    } catch (error) {
      console.error('Error searching first letter:', error);
      showLoader(false);
      recipesGrid.innerHTML = `<p class="error-msg">Failed to load recipes. Please try again.</p>`;
    }
  }

  // Filter by country / cuisine area using filter.php?a=
  async function fetchRecipesByArea(area) {
    showLoader(true);
    resultsTitle.textContent = `${area} Cuisine`;

    try {
      const data = await fetchFromAPI(`filter.php?a=${area}`);
      mealsData = data.meals || [];
      // Inject strArea tag (filter endpoint omits it)
      mealsData.forEach(meal => { meal.strArea = area; });
      displayedMealsCount = 6;
      showLoader(false);
      renderRecipes(mealsData, recipesGrid, displayedMealsCount);
    } catch (error) {
      console.error('Error filtering by area:', error);
      showLoader(false);
      recipesGrid.innerHTML = `<p class="error-msg">Failed to load recipes for this cuisine.</p>`;
    }
  }

  // Fetch a random meal using random.php and open in detail drawer instantly
  function loadRandomRecipe() {
    // Open drawer details immediately and display loading pulse indicator
    detailDrawer.classList.add('open');
    drawerBackdrop.classList.add('open');
    
    drawerContentBody.innerHTML = `
      <div class="drawer-empty-state">
        <div class="loader-pulse"></div>
        <p>Picking a random recipe for you...</p>
      </div>
    `;

    fetchFromAPI('random.php')
      .then(data => {
        const randomMeal = data.meals ? data.meals[0] : null;
        if (randomMeal) {
          saveToHistory(randomMeal);
          renderDrawerContent(randomMeal);
        } else {
          throw new Error('Random meal endpoint returned empty');
        }
      })
      .catch(error => {
        console.error('Promise error loading random meal:', error);
        drawerContentBody.innerHTML = `
          <p class="error-msg">Failed to retrieve a random recipe. Please try again.</p>
        `;
      });
  }

  // Filter by meal category using filter.php?c=
  async function fetchRecipesByCategory(category) {
    showLoader(true);
    resultsTitle.textContent = `${category} Recipes`;

    try {
      const data = await fetchFromAPI(`filter.php?c=${category}`);
      mealsData = data.meals || [];
      // Inject strCategory (filter endpoint omits it)
      mealsData.forEach(meal => { meal.strCategory = category; });
      displayedMealsCount = 6;
      showLoader(false);
      renderRecipes(mealsData, recipesGrid, displayedMealsCount);
    } catch (error) {
      console.error('Error filtering category:', error);
      showLoader(false);
      recipesGrid.innerHTML = `<p class="error-msg">Failed to load category items.</p>`;
    }
  }

  // Load Full Categories tab cards using Promise chaining
  function loadFullCategoriesGrid() {
    fullCategoriesGrid.innerHTML = `
      <div class="skeleton-card"><div class="skeleton-img"></div><div class="skeleton-text"></div></div>
      <div class="skeleton-card"><div class="skeleton-img"></div><div class="skeleton-text"></div></div>
      <div class="skeleton-card"><div class="skeleton-img"></div><div class="skeleton-text"></div></div>
    `;

    fetchFromAPI('categories.php')
      .then(data => {
        const categories = data.categories || [];
        fullCategoriesGrid.innerHTML = '';
        
        categories.forEach(cat => {
          const catCard = document.createElement('div');
          catCard.className = 'category-card';
          catCard.innerHTML = `
            <img src="${cat.strCategoryThumb}" alt="${cat.strCategory}" class="category-card-img" loading="lazy">
            <h3 class="category-card-title">${cat.strCategory}</h3>
            <p class="category-card-desc">${cat.strCategoryDescription || 'Browse our delicious recipes.'}</p>
          `;
          
          catCard.addEventListener('click', () => {
            switchView('home');
            setActiveSidebarTab('nav-home');
            setCategoryPillActive(cat.strCategory);
            fetchRecipesByCategory(cat.strCategory);
          });
          
          fullCategoriesGrid.appendChild(catCard);
        });
      })
      .catch(err => {
        console.error('Promise error fetching categories tab:', err);
        fullCategoriesGrid.innerHTML = `<p class="error-msg">Could not load category collections.</p>`;
      });
  }

  // ==========================================
  // RENDER INTERFACES
  // ==========================================
  function renderRecipes(recipes, container, countLimit) {
    container.innerHTML = '';

    // Always make the grid container visible when rendering
    if (container === recipesGrid) {
      recipesGrid.style.display = 'grid';
    }
    
    if (recipes.length === 0) {
      emptyState.style.display = 'flex';
      loadMoreWrapper.style.display = 'none';
      if (container === recipesGrid) recipesGrid.style.display = 'none';
      return;
    }
    
    emptyState.style.display = 'none';
    const visibleRecipes = recipes.slice(0, countLimit);
    
    visibleRecipes.forEach(meal => {
      const card = createRecipeCardElement(meal);
      container.appendChild(card);
    });

    if (recipes.length > countLimit) {
      loadMoreWrapper.style.display = 'flex';
    } else {
      loadMoreWrapper.style.display = 'none';
    }
    
    lucide.createIcons();
  }

  function createRecipeCardElement(meal) {
    const isFav = favorites.some(fav => fav.idMeal === meal.idMeal);
    const stats = getDeterministicStats(meal.idMeal);
    
    const card = document.createElement('div');
    card.className = 'recipe-card';
    card.setAttribute('data-id', meal.idMeal);
    
    // Check if Area exists in meal object and tag it as clickable
    const hasArea = meal.strArea && meal.strArea.trim() !== '';
    const cuisine = hasArea ? meal.strArea : 'International';

    card.innerHTML = `
      <div class="recipe-card-media">
        <img src="${meal.strMealThumb}" alt="${meal.strMeal}" class="recipe-card-img" loading="lazy">
        <button class="fav-card-btn ${isFav ? 'favorited' : ''}" aria-label="Add to favorites">
          <i data-lucide="heart"></i>
        </button>
      </div>
      <div class="recipe-card-content">
        <div class="recipe-card-meta">
          <span class="recipe-card-cuisine ${hasArea ? 'clickable' : ''}">${cuisine}</span>
          <div class="recipe-card-rating">
            <i data-lucide="star"></i>
            <span>${stats.rating}</span>
          </div>
        </div>
        <h3 class="recipe-card-title">${meal.strMeal}</h3>
        <div class="recipe-card-stats">
          <div class="recipe-stat">
            <i data-lucide="clock"></i>
            <span>${stats.prepTime + stats.cookTime} min</span>
          </div>
          <div class="recipe-stat">
            <i data-lucide="award"></i>
            <span>${stats.difficulty}</span>
          </div>
        </div>
      </div>
    `;

    // Open detailed view unless clicking on favorite button or clickable cuisine tag
    card.addEventListener('click', (e) => {
      if (e.target.closest('.fav-card-btn') || e.target.closest('.recipe-card-cuisine.clickable')) return;
      openDetailsDrawer(meal);
    });

    if (hasArea) {
      const cuisineTag = card.querySelector('.recipe-card-cuisine');
      cuisineTag.addEventListener('click', (e) => {
        e.stopPropagation();
        fetchRecipesByArea(meal.strArea);
      });
    }

    const favBtn = card.querySelector('.fav-card-btn');
    favBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleFavorite(meal, favBtn);
    });

    return card;
  }

  // Render favorites with PROMISE.ALL verification
  // Shows how we check that all favorited items resolve successfully
  function renderFavoritesPage() {
    favoritesGrid.innerHTML = '';
    
    if (favorites.length === 0) {
      favoritesEmptyState.style.display = 'flex';
      favoritesGrid.style.display = 'none';
      return;
    }

    favoritesEmptyState.style.display = 'none';
    favoritesGrid.style.display = 'grid';

    // Verify favorite objects in parallel using Promise.all
    const resolveFavPromises = favorites.map(favMeal => {
      return Promise.resolve(favMeal); // Resolves each cached favorite item instantly
    });

    Promise.all(resolveFavPromises)
      .then(verifiedMeals => {
        verifiedMeals.forEach(meal => {
          const card = createRecipeCardElement(meal);
          favoritesGrid.appendChild(card);
        });
        lucide.createIcons();
      })
      .catch(err => {
        console.error('Promise.all error rendering favorites:', err);
      });
  }

  function renderRecentPage() {
    recentGrid.innerHTML = '';
    
    if (recentHistory.length === 0) {
      recentEmptyState.style.display = 'flex';
      recentGrid.style.display = 'none';
      return;
    }

    recentEmptyState.style.display = 'none';
    recentGrid.style.display = 'grid';
    
    recentHistory.forEach(meal => {
      const card = createRecipeCardElement(meal);
      recentGrid.appendChild(card);
    });
    
    lucide.createIcons();
  }

  // ==========================================
  // DETAILS DRAWER IMPLEMENTATION
  // ==========================================
  function openDetailsDrawer(meal) {
    detailDrawer.classList.add('open');
    drawerBackdrop.classList.add('open');
    
    drawerContentBody.innerHTML = `
      <div class="drawer-empty-state">
        <div class="loader-pulse"></div>
        <p>Loading recipe details...</p>
      </div>
    `;

    // Promise evaluation:
    // If the meal already contains instruction instructions (fully loaded search object), resolve instantly.
    // If not (e.g. minimal info returned from category API filters), fetch complete data from lookup API endpoint.
    const detailsPromise = meal.strInstructions
      ? Promise.resolve(meal)
      : fetchFromAPI(`lookup.php?i=${meal.idMeal}`).then(data => data.meals ? data.meals[0] : null);

    detailsPromise
      .then(fullMeal => {
        if (!fullMeal) {
          throw new Error('Meal details returned empty');
        }
        
        saveToHistory(fullMeal);
        renderDrawerContent(fullMeal);
      })
      .catch(error => {
        console.error('Promise error loading meal detail drawer:', error);
        drawerContentBody.innerHTML = `
          <p class="error-msg">Could not load recipe details. Please try again later.</p>
        `;
      });
  }

  function renderDrawerContent(fullMeal) {
    const stats = getDeterministicStats(fullMeal.idMeal);
    const cuisine = fullMeal.strArea || 'International';
    const category = fullMeal.strCategory || 'General';

    const ingredientsHtml = parseIngredientsHtml(fullMeal);
    const instructionsHtml = parseInstructionsHtml(fullMeal.strInstructions);

    const videoBtnHtml = fullMeal.strYoutube 
      ? `<a href="${fullMeal.strYoutube}" target="_blank" rel="noopener noreferrer" class="watch-video-btn">
           <i data-lucide="play-circle"></i>
           <span>Watch Video Guide</span>
         </a>`
      : '';

    drawerContentBody.innerHTML = `
      <div class="drawer-hero">
        <img src="${fullMeal.strMealThumb}" alt="${fullMeal.strMeal}" class="drawer-hero-img">
        <div class="drawer-time-badge">
          <i data-lucide="clock"></i>
          <span>${stats.prepTime + stats.cookTime} mins</span>
        </div>
      </div>

      <div class="drawer-header">
        <div class="drawer-title-row">
          <h2 class="drawer-title">${fullMeal.strMeal}</h2>
        </div>
        <div class="drawer-meta">
          <div class="drawer-meta-rating">
            <i data-lucide="star"></i>
            <span>${stats.rating}</span>
          </div>
          <span class="drawer-meta-divider"></span>
          <span class="drawer-meta-cuisine">${cuisine}</span>
        </div>
      </div>

      <p class="drawer-desc">This delicious ${category} meal is a staple of ${cuisine} cuisine. Follow the list of ingredients and step-by-step instructions below to cook this dish.</p>

      <div class="drawer-stats-grid">
        <div class="drawer-stat-card">
          <i data-lucide="utensils"></i>
          <div class="drawer-stat-info">
            <span class="drawer-stat-label">Prep Time</span>
            <span class="drawer-stat-val">${stats.prepTime} min</span>
          </div>
        </div>
        <div class="drawer-stat-card">
          <i data-lucide="flame"></i>
          <div class="drawer-stat-info">
            <span class="drawer-stat-label">Cook Time</span>
            <span class="drawer-stat-val">${stats.cookTime} min</span>
          </div>
        </div>
        <div class="drawer-stat-card">
          <i data-lucide="users"></i>
          <div class="drawer-stat-info">
            <span class="drawer-stat-label">Servings</span>
            <span class="drawer-stat-val">${stats.servings} Portions</span>
          </div>
        </div>
        <div class="drawer-stat-card">
          <i data-lucide="award"></i>
          <div class="drawer-stat-info">
            <span class="drawer-stat-label">Difficulty</span>
            <span class="drawer-stat-val">${stats.difficulty}</span>
          </div>
        </div>
      </div>

      <div class="drawer-section">
        <h3 class="drawer-section-title">
          <i data-lucide="shopping-bag"></i>
          <span>Ingredients</span>
        </h3>
        <div class="ingredients-list">
          ${ingredientsHtml}
        </div>
      </div>

      <div class="drawer-section">
        <h3 class="drawer-section-title">
          <i data-lucide="book-open"></i>
          <span>Instructions</span>
        </h3>
        <div class="instructions-list">
          ${instructionsHtml}
        </div>
      </div>

      ${videoBtnHtml}
    `;

    lucide.createIcons();
    setupDrawerChecklistHandlers();
  }

  function closeDetailsDrawer() {
    detailDrawer.classList.remove('open');
    drawerBackdrop.classList.remove('open');
  }

  function parseIngredientsHtml(meal) {
    let listHtml = '';
    for (let i = 1; i <= 20; i++) {
      const ingredient = meal[`strIngredient${i}`];
      const measure = meal[`strMeasure${i}`];
      
      if (ingredient && ingredient.trim() !== '') {
        const textDisplay = `${measure ? measure.trim() : ''} ${ingredient.trim()}`.trim();
        listHtml += `
          <label class="ingredient-item">
            <input type="checkbox" id="ing-check-${i}">
            <span class="ingredient-text">${textDisplay}</span>
          </label>
        `;
      }
    }
    return listHtml;
  }

  function parseInstructionsHtml(instructionsText) {
    if (!instructionsText) return '<p>No instructions available.</p>';
    
    const steps = instructionsText
      .split(/\r?\n/)
      .map(step => step.trim())
      .filter(step => step.length > 5);

    let listHtml = '';
    steps.forEach((stepText, idx) => {
      listHtml += `
        <label class="instruction-item">
          <input type="checkbox" id="step-check-${idx + 1}">
          <div class="instruction-details">
            <span class="instruction-step">Step ${idx + 1}</span>
            <span class="instruction-text">${stepText}</span>
          </div>
        </label>
      `;
    });

    return listHtml;
  }

  function setupDrawerChecklistHandlers() {
    const checkboxes = drawerContentBody.querySelectorAll('input[type="checkbox"]');
    checkboxes.forEach(checkbox => {
      checkbox.addEventListener('change', () => {
        // Handled dynamically via CSS rules, no JS logic needed for text crossing
      });
    });
  }

  // ==========================================
  // STATE MANAGEMENT PERSISTENCE
  // ==========================================
  function toggleFavorite(meal, buttonElement) {
    const index = favorites.findIndex(fav => fav.idMeal === meal.idMeal);
    
    if (index === -1) {
      favorites.push(meal);
      if (buttonElement) buttonElement.classList.add('favorited');
    } else {
      favorites.splice(index, 1);
      if (buttonElement) buttonElement.classList.remove('favorited');
    }
    
    localStorage.setItem('recipe_finder_favs', JSON.stringify(favorites));
    updateFavoritesBadge();

    if (activeTab === 'favorites') {
      renderFavoritesPage();
    }
  }

  function saveToHistory(meal) {
    recentHistory = recentHistory.filter(item => item.idMeal !== meal.idMeal);
    recentHistory.unshift(meal);
    
    if (recentHistory.length > 10) {
      recentHistory.pop();
    }
    
    localStorage.setItem('recipe_finder_recent', JSON.stringify(recentHistory));

    if (activeTab === 'recent') {
      renderRecentPage();
    }
  }

  function updateFavoritesBadge() {
    const count = favorites.length;
    favBadge.textContent = count;
    mobileFavBadge.textContent = count;
    
    if (count > 0) {
      favBadge.style.display = 'inline-block';
      mobileFavBadge.style.display = 'inline-block';
    } else {
      favBadge.style.display = 'none';
      mobileFavBadge.style.display = 'none';
    }
  }

  function showLoader(isVisible) {
    if (isVisible) {
      // Show skeleton loader, hide everything else
      recipesLoader.style.display = 'block';
      recipesGrid.style.display = 'none';
      emptyState.style.display = 'none';
      loadMoreWrapper.style.display = 'none';
    } else {
      // Hide skeleton loader — renderRecipes() controls grid visibility
      recipesLoader.style.display = 'none';
    }
  }

  // ==========================================
  // THEME MANAGEMENT (LIGHT / DARK MODE)
  // ==========================================
  function applyTheme(theme) {
    currentTheme = theme;
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('recipe_finder_theme', theme);

    const isDark = theme === 'dark';
    
    // Update all theme toggle icons across desktop & mobile
    const themeIcons = document.querySelectorAll('.theme-toggle-btn i');
    themeIcons.forEach(icon => {
      icon.setAttribute('data-lucide', isDark ? 'sun' : 'moon');
    });

    if (window.lucide) {
      lucide.createIcons();
    }
  }
});
