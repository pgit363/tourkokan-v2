/**
 * SkeletonBox — one placeholder shape, kept for the screens that use it.
 * Drawn by the app's skeleton (Skeleton.js): put it inside a SkeletonGroup so
 * every shape on the screen sweeps together.
 */
import React from 'react';
import PropTypes from 'prop-types';
import {Shape} from './Skeleton';

const SkeletonBox = ({width, height, borderRadius = 6, style}) => (
  <Shape width={width} height={height} radius={borderRadius} style={style} />
);

SkeletonBox.propTypes = {
  width: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
  height: PropTypes.number,
  borderRadius: PropTypes.number,
  style: PropTypes.any,
};

export default SkeletonBox;
