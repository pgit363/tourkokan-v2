import React from 'react';
import styles from './Styles';
import {Shape as Skeleton, SkeletonGroup} from '../Common/Skeleton';
import {useTranslation} from 'react-i18next';

const PackageCardSkeleton = ({cardType}) => {
  const {t} = useTranslation();

  return (
    <SkeletonGroup>
      <Skeleton
        style={
          cardType == 'small' ? styles.packageCardSmall : styles.packageCardLong
        }
      />
    </SkeletonGroup>
  );
};

export default PackageCardSkeleton;
