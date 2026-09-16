'use strict';

// Include padding and borders so a padded status card cannot overlap the chart.
module.exports = function bottomOfElements (elements) {
  return Math.max.apply(Math, elements.map(function (element) {
    var offset = element.offset();
    return offset ? offset.top + element.outerHeight() : 0;
  }));
};
