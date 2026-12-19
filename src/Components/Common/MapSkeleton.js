import {Shape as Skeleton, SkeletonGroup} from './Skeleton';
import React from 'react';
import styles from './Styles';

const MapSkeleton = () => {
  return (
    <SkeletonGroup>
      <Skeleton style={styles.profileMapView} />
    </SkeletonGroup>
  );
};

export default MapSkeleton;
