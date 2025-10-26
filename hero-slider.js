// hero-slider.js
// Dynamically builds hero slides from an array of image URLs and crossfades between them.

(function() {
  const slidesData = [
    {
      src: 'https://www.universal-music.co.jp/ado/wp-content/uploads/sites/3692/2024/10/bnr_01_2-1024x305.jpg',
      title: 'Ado - Official News',
      caption: 'Latest updates and releases from Ado',
      link: 'https://www.universal-music.co.jp/ado/'
    },
    {
      src: 'https://www.universal-music.co.jp/ado/wp-content/uploads/sites/3692/2024/11/Ado_%E5%BF%83%E8%87%93_banner_%E7%89%B9%E8%A8%AD%E3%82%B5%E3%82%A4%E3%83%88_2-1024x410.jpg',
      title: 'Ado - 心臓 Banner',
      caption: 'Special banner and releases',
      link: 'https://www.universal-music.co.jp/ado/news/'
    },
    {
      src: 'https://www.universal-music.co.jp/ado/wp-content/uploads/sites/3692/2024/10/Ado_bnr1024%C3%97312.jpg',
      title: 'Tour Announcements',
      caption: 'Upcoming shows and tickets',
      link: '#tour-section'
    },
    {
      src: 'https://www.universal-music.co.jp/ado/wp-content/uploads/sites/3692/2024/04/Ado_Zanmu_Banner_800x300.jpg',
      title: 'Zanmu Release',
      caption: 'Listen to Zanmu now',
      link: '#music-search-section'
    },
    {
      src: 'https://www.universal-music.co.jp/ado/wp-content/uploads/sites/3692/2024/10/bnr_01_2-1024x305.jpg',
      title: 'Back Catalogue',
      caption: 'Explore Ado’s discography',
      link: '#top5-section'
    },
    {
      src: 'https://www.universal-music.co.jp/ado/wp-content/uploads/sites/3692/2025/01/ado-banner_adobum_2-1024x312.jpg',
      title: 'Adobum Banner',
      caption: 'Special collaborations and more',
      link: 'https://www.universal-music.co.jp/ado/'
    }
  ];

  function initHeroSlider() {
    const sliderContainer = document.querySelector('.hero-slider');
    if (!sliderContainer) return;

    // remove any existing slides (if present)
    sliderContainer.innerHTML = '';

    slidesData.forEach((s, i) => {
      const slide = document.createElement('div');
  slide.className = 'slide';

  // image element (responsive)
  const img = document.createElement('img');
  img.className = 'slide-img';
  img.alt = s.title || 'hero image';
  img.src = s.src;
  img.loading = 'lazy';
  img.decoding = 'async';
  // consider adding loading="lazy" if desired
  slide.appendChild(img);

  // caption overlay
  const overlay = document.createElement('div');
      overlay.className = 'slide-caption';
      overlay.innerHTML = `
        <div class="caption-inner">
          <h3 class="caption-title">${s.title}</h3>
          <p class="caption-text">${s.caption}</p>
          <a href="${s.link}" class="caption-cta">Learn more</a>
        </div>
      `;
  slide.appendChild(overlay);

      if (i === 0) slide.classList.add('active');
      sliderContainer.appendChild(slide);
    });

    // add controls: prev/next
    const prevBtn = document.createElement('button');
    prevBtn.className = 'hero-prev';
    prevBtn.setAttribute('aria-label', 'Previous slide');
    prevBtn.innerHTML = '&#10094;';
    const nextBtn = document.createElement('button');
    nextBtn.className = 'hero-next';
    nextBtn.setAttribute('aria-label', 'Next slide');
    nextBtn.innerHTML = '&#10095;';
    sliderContainer.appendChild(prevBtn);
    sliderContainer.appendChild(nextBtn);

    // add dots
    const dotsContainer = document.createElement('div');
    dotsContainer.className = 'hero-dots';
    slidesData.forEach((_, i) => {
      const dot = document.createElement('button');
      dot.className = 'hero-dot';
      dot.setAttribute('aria-label', `Go to slide ${i+1}`);
      if (i === 0) dot.classList.add('active');
      dot.addEventListener('click', () => goToSlide(i));
      dotsContainer.appendChild(dot);
    });
    sliderContainer.appendChild(dotsContainer);

    let current = 0;
    const slides = Array.from(sliderContainer.querySelectorAll('.slide'));
    const dots = Array.from(sliderContainer.querySelectorAll('.hero-dot'));
    const total = slides.length;
    const interval = 6000; // 6s per slide

    let timer = setInterval(nextSlide, interval);

    function nextSlide() {
      goToSlide((current + 1) % total);
    }

    function prevSlide() {
      goToSlide((current - 1 + total) % total);
    }

    function goToSlide(idx) {
      if (idx === current) return;
      slides[current].classList.remove('active');
      dots[current] && dots[current].classList.remove('active');
      slides[idx].classList.add('active');
      dots[idx] && dots[idx].classList.add('active');
      current = idx;
      // reset timer
      clearInterval(timer);
      timer = setInterval(nextSlide, interval);
    }

    prevBtn.addEventListener('click', prevSlide);
    nextBtn.addEventListener('click', nextSlide);
  }

  // init on DOMContentLoaded
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initHeroSlider);
  } else {
    initHeroSlider();
  }
})();
