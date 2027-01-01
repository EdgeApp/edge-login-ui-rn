import * as React from 'react'
import { View } from 'react-native'
import { cacheStyles } from 'react-native-patina'

import { ChevronRightIcon } from '../icons/ThemedIcons'
import { Theme, ThemeProps, withTheme } from '../services/ThemeContext'
import { EdgeText } from '../themed/EdgeText'
import { EdgeTouchableWithoutFeedback } from './EdgeTouchableWithoutFeedback'

interface OwnProps {
  body: string
  onPress?: () => void | Promise<void>
  title: string
  type: 'static' | 'touchable'
  contentPadding?: boolean
  disabled?: boolean
}
type Props = OwnProps & ThemeProps

export class TileComponent extends React.PureComponent<Props> {
  render() {
    const {
      body,
      title,
      contentPadding = true,
      theme,
      type,
      onPress,
      disabled
    } = this.props
    const styles = getStyles(theme)

    return (
      <EdgeTouchableWithoutFeedback
        onPress={onPress}
        disabled={type === 'static' || disabled}
      >
        <View>
          <View style={styles.container}>
            <View
              style={[
                styles.content,
                contentPadding ? styles.contentPadding : null
              ]}
            >
              <EdgeText style={styles.textHeader}>{title}</EdgeText>
              <EdgeText
                style={
                  disabled === true ? styles.textBodyDisabled : styles.textBody
                }
                numberOfLines={3}
                ellipsizeMode="tail"
              >
                {body}
              </EdgeText>
            </View>
            {type === 'touchable' ? (
              <View style={styles.iconContainer}>
                <ChevronRightIcon
                  color={
                    disabled === true
                      ? theme.iconDeactivated
                      : theme.iconTappable
                  }
                  size={theme.rem(1)}
                />
              </View>
            ) : null}
          </View>
          <View style={styles.divider} />
        </View>
      </EdgeTouchableWithoutFeedback>
    )
  }
}

const getStyles = cacheStyles((theme: Theme) => ({
  container: {
    backgroundColor: theme.tileBackground,
    paddingHorizontal: theme.rem(1),
    marginTop: theme.rem(1),
    paddingBottom: theme.rem(1),
    flexDirection: 'row',
    alignItems: 'center'
  },
  content: {
    flex: 1
  },
  contentPadding: {
    paddingLeft: theme.rem(0.25)
  },
  iconContainer: {
    justifyContent: 'center',
    alignItems: 'center'
  },
  textHeader: {
    color: theme.secondaryText,
    fontSize: theme.rem(0.75),
    paddingBottom: theme.rem(0.25),
    paddingRight: theme.rem(1)
  },
  textBody: {
    color: theme.primaryText,
    fontSize: theme.rem(1)
  },
  divider: {
    height: theme.thinLineWidth,
    marginLeft: theme.rem(1),
    borderBottomWidth: theme.thinLineWidth,
    borderBottomColor: theme.lineDivider
  },
  textBodyDisabled: {
    color: theme.deactivatedText,
    fontSize: theme.rem(1)
  }
}))

export const Tile = withTheme(TileComponent)
