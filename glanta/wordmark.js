// The wordmark's dots are placed for New York. Where the serif stack falls back to Georgia
// (everywhere but Apple browsers), add a class so CSS can move them over Georgia's "a".
(function () {
	function width(family) {
		var s = document.createElement("span");
		s.textContent = "aaaaaaaaaa";
		s.style.cssText =
			"position:absolute;visibility:hidden;font-size:100px;font-weight:500;white-space:nowrap;font-family:" +
			family;
		document.body.appendChild(s);
		var w = s.getBoundingClientRect().width;
		s.remove();
		return w;
	}
	if (width('"New York", ui-serif, Georgia, serif') === width("Georgia")) {
		document.documentElement.classList.add("wm-georgia");
	}
})();
